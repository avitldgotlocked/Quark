use serde::Serialize;
use serde_json::Value;
use std::fs;
use std::path::{Component, Path, PathBuf};

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InstalledExtension {
    pub id: String,
    pub name: String,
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
            installed.push(InstalledExtension { id, name });
        }
        installed.sort_by(|left, right| left.name.to_lowercase().cmp(&right.name.to_lowercase()));
        Ok(installed)
    }

    pub fn read_file(&self, id: &str, relative: &str) -> Result<String, String> {
        let directory = self.extension_dir(id)?;
        let relative_path = Path::new(relative);
        if relative_path.is_absolute()
            || relative_path.components().any(|component| {
                matches!(
                    component,
                    Component::ParentDir | Component::RootDir | Component::Prefix(_)
                )
            })
        {
            return Err("path is outside the extension".to_string());
        }
        let candidate = directory.join(relative_path);
        let resolved = strip_verbatim(candidate.canonicalize().map_err(|err| err.to_string())?);
        let root = strip_verbatim(directory.canonicalize().map_err(|err| err.to_string())?);
        if !resolved.starts_with(&root) {
            return Err("path is outside the extension".to_string());
        }
        fs::read_to_string(resolved).map_err(|err| err.to_string())
    }

    pub fn install(&self, source: &Path) -> Result<String, String> {
        if !source.is_dir() {
            return Err("extension source is not a directory".to_string());
        }
        let manifest = read_manifest(source)?;
        let id = manifest
            .get("id")
            .and_then(Value::as_str)
            .ok_or_else(|| "extension id is missing".to_string())?;
        if !valid_extension_id(id) {
            return Err(format!("extension id is not allowed: {id}"));
        }
        fs::create_dir_all(&self.root).map_err(|err| err.to_string())?;
        let root = strip_verbatim(self.root.canonicalize().map_err(|err| err.to_string())?);
        let destination = root.join(id);
        if destination.parent() != Some(root.as_path()) {
            return Err("extension id is not allowed".to_string());
        }
        if destination.exists() {
            fs::remove_dir_all(&destination).map_err(|err| err.to_string())?;
        }
        copy_dir(source, &destination)?;
        Ok(id.to_string())
    }

    pub fn directory(&self, id: &str) -> Result<PathBuf, String> {
        self.extension_dir(id)
    }

    pub fn remove(&self, id: &str) -> Result<(), String> {
        let directory = self.extension_dir(id)?;
        fs::remove_dir_all(directory).map_err(|err| err.to_string())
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

fn copy_dir(source: &Path, destination: &Path) -> Result<(), String> {
    fs::create_dir_all(destination).map_err(|err| err.to_string())?;
    for entry in fs::read_dir(source).map_err(|err| err.to_string())? {
        let entry = entry.map_err(|err| err.to_string())?;
        let target = destination.join(entry.file_name());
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
