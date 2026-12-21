use serde::Serialize;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::fs::{self, File};
use std::io::{Cursor, Read};
use std::path::{Component, Path, PathBuf};
use zip::ZipArchive;

const PACKAGE_LIMIT: u64 = 32_000_000;
const PACKAGE_FILES: usize = 4_000;
const UNPACKED_LIMIT: u64 = 128_000_000;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InstalledExtension {
    pub id: String,
    pub name: String,
    pub path: String,
    pub storage_path: String,
    pub global_storage_path: String,
}

pub struct ExtensionStore {
    root: PathBuf,
}

impl ExtensionStore {
    pub fn new(root: PathBuf) -> Self {
        Self { root }
    }

    pub fn list(&self) -> Result<Vec<InstalledExtension>, String> {
        if !self.root.is_dir() {
            return Ok(Vec::new());
        }
        let mut installed = Vec::new();
        for entry in fs::read_dir(&self.root).map_err(|err| err.to_string())? {
            let entry = entry.map_err(|err| err.to_string())?;
            if !entry.path().is_dir() {
                continue;
            }
            let id = entry.file_name().to_string_lossy().into_owned();
            if !valid_extension_id(&id) {
                continue;
            }
            let name = read_manifest(&entry.path())
                .ok()
                .and_then(|value| value.get("name").and_then(Value::as_str).map(str::to_string))
                .filter(|name| !name.is_empty())
                .unwrap_or_else(|| id.clone());
            let (storage_path, global_storage_path) = self.storage_paths(&id);
            let _ = fs::create_dir_all(&storage_path);
            installed.push(InstalledExtension {
                path: entry.path().to_string_lossy().into_owned(),
                id,
                name,
                storage_path: storage_path.to_string_lossy().into_owned(),
                global_storage_path: global_storage_path.to_string_lossy().into_owned(),
            });
        }
        installed.sort_by(|left, right| left.name.to_lowercase().cmp(&right.name.to_lowercase()));
        Ok(installed)
    }

    pub fn read_file(&self, id: &str, relative: &str) -> Result<String, String> {
        let directory = self.extension_dir(id)?;
        let relative_path = contained_relative(relative)?;
        let candidate = directory.join(relative_path);
        let resolved = strip_verbatim(candidate.canonicalize().map_err(|err| err.to_string())?);
        let root = strip_verbatim(directory.canonicalize().map_err(|err| err.to_string())?);
        if !resolved.starts_with(&root) {
            return Err("path is outside the extension".to_string());
        }
        fs::read_to_string(resolved).map_err(|err| err.to_string())
    }

    pub fn install(&self, source: &Path) -> Result<String, String> {
        if source.is_file() {
            return self.install_package(source);
        }
        self.install_folder(source)
    }

    pub fn directory(&self, id: &str) -> Result<PathBuf, String> {
        self.extension_dir(id)
    }

    pub fn remove(&self, id: &str) -> Result<(), String> {
        let directory = self.extension_dir(id)?;
        fs::remove_dir_all(directory).map_err(|err| err.to_string())
    }

    pub fn set_denials(&self, denials: &Value) -> Result<(), String> {
        fs::create_dir_all(&self.root).map_err(|err| err.to_string())?;
        let text = serde_json::to_string(denials).map_err(|err| err.to_string())?;
        fs::write(self.root.join(".quark-denials.json"), text).map_err(|err| err.to_string())
    }

    pub fn require_permission(&self, id: &str, permission: &str) -> Result<(), String> {
        let manifest = read_manifest(&self.extension_dir(id)?)?;
        let requested = manifest
            .get("permissions")
            .and_then(Value::as_array)
            .is_some_and(|items| items.iter().any(|item| item.as_str() == Some(permission)));
        if !requested || self.denied(id).iter().any(|item| item == permission) {
            return Err(format!("permission denied: {permission}"));
        }
        Ok(())
    }

    fn install_folder(&self, source: &Path) -> Result<String, String> {
        if !source.is_dir() {
            return Err("extension source is not a directory".to_string());
        }
        let manifest = read_manifest(source)?;
        let id = manifest_id(&manifest)?;
        let destination = self.destination(id)?;
        if destination.exists() {
            fs::remove_dir_all(&destination).map_err(|err| err.to_string())?;
        }
        copy_dir(source, &destination)?;
        Ok(id.to_string())
    }

    fn install_package(&self, source: &Path) -> Result<String, String> {
        let extension = source.extension().and_then(|item| item.to_str()).unwrap_or("");
        if !extension.eq_ignore_ascii_case("zip") && !extension.eq_ignore_ascii_case("quark-extension") {
            return Err("extension package must be a .zip file".to_string());
        }
        let bytes = fs::read(source).map_err(|err| err.to_string())?;
        self.install_package_bytes(bytes)
    }

    pub fn install_package_bytes(&self, bytes: Vec<u8>) -> Result<String, String> {
        if bytes.len() as u64 > PACKAGE_LIMIT {
            return Err("extension package is too large".to_string());
        }
        let hash = hex_sha256(&bytes);
        let mut archive = ZipArchive::new(Cursor::new(bytes)).map_err(|err| format!("extension package is not a valid archive: {err}"))?;
        if archive.len() > PACKAGE_FILES {
            return Err("extension package is too large".to_string());
        }
        let mut names = Vec::new();
        for index in 0..archive.len() {
            let entry = archive.by_index(index).map_err(|err| err.to_string())?;
            if entry.is_dir() {
                continue;
            }
            let name = entry.name().replace('\\', "/");
            if name.is_empty() || contained_relative(&name).is_err() || entry.enclosed_name().is_none() {
                return Err("extension package contains an unsafe path".to_string());
            }
            names.push((index, name));
        }
        let manifest_entry = manifest_entry(&names)?;
        let manifest_text = read_zip_entry(&mut archive, manifest_entry.0)?;
        let manifest: Value = serde_json::from_str(&manifest_text).map_err(|err| err.to_string())?;
        let id = manifest_id(&manifest)?;
        if let Some(wrapper) = &manifest_entry.1 {
            if wrapper != id {
                return Err("extension id does not match its folder".to_string());
            }
        }
        let version = manifest.get("version").and_then(Value::as_str).unwrap_or("0.0.0");
        let incoming = parse_version(version).ok_or_else(|| "version must be major.minor.patch".to_string())?;
        let destination = self.destination(id)?;
        if destination.is_dir() {
            let current = read_manifest(&destination)
                .ok()
                .and_then(|value| value.get("version").and_then(Value::as_str).map(str::to_string))
                .unwrap_or_else(|| "0.0.0".to_string());
            let installed = parse_version(&current).unwrap_or((0, 0, 0));
            if incoming <= installed {
                return Err(format!("extension {id} is already installed at {current}"));
            }
        }
        let staging = self.root.join(format!(".install-{id}"));
        if staging.exists() {
            fs::remove_dir_all(&staging).map_err(|err| err.to_string())?;
        }
        fs::create_dir_all(&staging).map_err(|err| err.to_string())?;
        let prefix = manifest_entry.1.as_deref().map(|folder| format!("{folder}/")).unwrap_or_default();
        let result = self.unpack(&mut archive, &names, &prefix, &staging);
        if let Err(error) = result {
            let _ = fs::remove_dir_all(&staging);
            return Err(error);
        }
        let stamp = json!({ "sha256": hash, "version": version });
        fs::write(staging.join(".quark-install.json"), serde_json::to_string(&stamp).map_err(|err| err.to_string())?).map_err(|err| err.to_string())?;
        if destination.exists() {
            fs::remove_dir_all(&destination).map_err(|err| err.to_string())?;
        }
        fs::rename(&staging, &destination).map_err(|err| err.to_string())?;
        Ok(id.to_string())
    }

    fn unpack(
        &self,
        archive: &mut ZipArchive<Cursor<Vec<u8>>>,
        names: &[(usize, String)],
        prefix: &str,
        staging: &Path,
    ) -> Result<(), String> {
        let mut unpacked = 0u64;
        for (index, name) in names {
            let relative = name.strip_prefix(&prefix).unwrap_or(name);
            if relative.is_empty() {
                continue;
            }
            let target = staging.join(contained_relative(relative)?);
            if let Some(parent) = target.parent() {
                fs::create_dir_all(parent).map_err(|err| err.to_string())?;
            }
            let entry = archive.by_index(*index).map_err(|err| err.to_string())?;
            let remaining = UNPACKED_LIMIT.saturating_sub(unpacked);
            if entry.size() > PACKAGE_LIMIT || entry.size() > remaining {
                return Err("extension package is too large".to_string());
            }
            let mut output = File::create(&target).map_err(|err| err.to_string())?;
            let mut limited = entry.take(remaining.min(PACKAGE_LIMIT) + 1);
            let written = std::io::copy(&mut limited, &mut output).map_err(|err| err.to_string())?;
            unpacked += written;
            if written > PACKAGE_LIMIT || unpacked > UNPACKED_LIMIT {
                return Err("extension package is too large".to_string());
            }
        }
        Ok(())
    }

    fn destination(&self, id: &str) -> Result<PathBuf, String> {
        fs::create_dir_all(&self.root).map_err(|err| err.to_string())?;
        let root = strip_verbatim(self.root.canonicalize().map_err(|err| err.to_string())?);
        let destination = root.join(id);
        if destination.parent() != Some(root.as_path()) {
            return Err("extension id is not allowed".to_string());
        }
        Ok(destination)
    }

    fn extension_dir(&self, id: &str) -> Result<PathBuf, String> {
        if !valid_extension_id(id) {
            return Err("extension id is not allowed".to_string());
        }
        let directory = self.root.join(id);
        if !directory.is_dir() {
            return Err("extension was not found".to_string());
        }
        let root = strip_verbatim(self.root.canonicalize().map_err(|err| err.to_string())?);
        let resolved = strip_verbatim(directory.canonicalize().map_err(|err| err.to_string())?);
        if !resolved.starts_with(&root) {
            return Err("extension id is not allowed".to_string());
        }
        Ok(resolved)
    }

    fn storage_paths(&self, id: &str) -> (PathBuf, PathBuf) {
        let global = self
            .root
            .parent()
            .unwrap_or(self.root.as_path())
            .join("extension-data")
            .join(id);
        (global.join("workspace"), global)
    }

    fn denied(&self, id: &str) -> Vec<String> {
        let text = fs::read_to_string(self.root.join(".quark-denials.json")).unwrap_or_default();
        let value: Value = serde_json::from_str(&text).unwrap_or(Value::Null);
        value
            .get(id)
            .and_then(Value::as_array)
            .map(|items| items.iter().filter_map(|item| item.as_str().map(str::to_string)).collect())
            .unwrap_or_default()
    }
}

pub fn valid_extension_id(id: &str) -> bool {
    let mut chars = id.chars();
    let Some(first) = chars.next() else {
        return false;
    };
    first.is_ascii_alphanumeric()
        && id.len() <= 64
        && id
            .chars()
            .all(|ch| ch.is_ascii_alphanumeric() || ch == '.' || ch == '_' || ch == '-')
}

fn read_manifest(directory: &Path) -> Result<Value, String> {
    let text = fs::read_to_string(directory.join("extension.json")).map_err(|err| err.to_string())?;
    serde_json::from_str(&text).map_err(|err| err.to_string())
}

fn manifest_id(manifest: &Value) -> Result<&str, String> {
    let id = manifest.get("id").and_then(Value::as_str).ok_or_else(|| "extension id is missing".to_string())?;
    if !valid_extension_id(id) {
        return Err(format!("extension id is not allowed: {id}"));
    }
    Ok(id)
}

fn manifest_entry(names: &[(usize, String)]) -> Result<(usize, Option<String>), String> {
    let mut found: Vec<(usize, Option<String>)> = Vec::new();
    for (index, name) in names {
        let path = Path::new(name);
        if path.file_name().and_then(|item| item.to_str()) != Some("extension.json") {
            continue;
        }
        let depth = path.components().count();
        if depth == 1 {
            found.push((*index, None));
        } else if depth == 2 {
            let wrapper = path
                .components()
                .next()
                .and_then(|component| component.as_os_str().to_str())
                .unwrap_or("")
                .to_string();
            found.push((*index, Some(wrapper)));
        }
    }
    if found.len() != 1 {
        return Err("extension package must contain one extension.json".to_string());
    }
    Ok(found.remove(0))
}

fn read_zip_entry(archive: &mut ZipArchive<Cursor<Vec<u8>>>, index: usize) -> Result<String, String> {
    let mut entry = archive.by_index(index).map_err(|err| err.to_string())?;
    let mut text = String::new();
    entry.read_to_string(&mut text).map_err(|err| err.to_string())?;
    Ok(text)
}

fn contained_relative(value: &str) -> Result<PathBuf, String> {
    let path = Path::new(value);
    if value.is_empty()
        || path.is_absolute()
        || path.components().any(|component| {
            matches!(
                component,
                Component::ParentDir | Component::RootDir | Component::Prefix(_)
            )
        })
    {
        return Err("path is outside the extension".to_string());
    }
    Ok(path.to_path_buf())
}

fn parse_version(text: &str) -> Option<(u64, u64, u64)> {
    let mut parts = text.split('.');
    let major = parts.next()?.parse().ok()?;
    let minor = parts.next()?.parse().ok()?;
    let patch = parts.next()?.parse().ok()?;
    if parts.next().is_some() {
        return None;
    }
    Some((major, minor, patch))
}

fn hex_sha256(bytes: &[u8]) -> String {
    let digest = Sha256::digest(bytes);
    digest.iter().map(|byte| format!("{byte:02x}")).collect()
}

fn copy_dir(source: &Path, destination: &Path) -> Result<(), String> {
    fs::create_dir_all(destination).map_err(|err| err.to_string())?;
    for entry in fs::read_dir(source).map_err(|err| err.to_string())? {
        let entry = entry.map_err(|err| err.to_string())?;
        let target = destination.join(entry.file_name());
        if entry.file_type().map(|kind| kind.is_symlink()).unwrap_or(true) {
            continue;
        }
        if entry.path().is_dir() {
            copy_dir(&entry.path(), &target)?;
        } else {
            fs::copy(entry.path(), target).map_err(|err| err.to_string())?;
        }
    }
    Ok(())
}

fn strip_verbatim(path: PathBuf) -> PathBuf {
    let text = path.to_string_lossy();
    if let Some(rest) = text.strip_prefix(r"\\?\UNC\") {
        return PathBuf::from(format!(r"\\{rest}"));
    }
    if let Some(rest) = text.strip_prefix(r"\\?\") {
        return PathBuf::from(rest.to_string());
    }
    path
}
