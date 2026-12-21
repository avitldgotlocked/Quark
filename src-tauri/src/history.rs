use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

const MAX_SNAPSHOTS: usize = 30;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryEntry {
    pub id: String,
    pub saved_at: u64,
}

pub struct HistoryStore {
    root: PathBuf,
}

impl HistoryStore {
    pub fn new(root: PathBuf) -> Self {
        Self { root }
    }

    pub fn record(&self, path: &str, contents: &str) -> Result<(), String> {
        if path.is_empty() {
            return Err("path is required".to_string());
        }
        let dir = self.bucket(path);
        fs::create_dir_all(&dir).map_err(|err| err.to_string())?;
        let id = next_id(&dir);
        fs::write(dir.join(&id), contents).map_err(|err| err.to_string())?;
        prune(&dir)?;
        Ok(())
    }

    pub fn list(&self, path: &str) -> Result<Vec<HistoryEntry>, String> {
        let dir = self.bucket(path);
        if !dir.is_dir() {
            return Ok(Vec::new());
        }
        let mut entries = snapshot_ids(&dir)?;
        entries.sort_by(|left, right| right.saved_at.cmp(&left.saved_at).then(right.id.cmp(&left.id)));
        Ok(entries)
    }

    pub fn read(&self, path: &str, id: &str) -> Result<String, String> {
        if !valid_snapshot_id(id) {
            return Err("invalid history entry".to_string());
        }
        let file = self.bucket(path).join(id);
        if !file.is_file() {
            return Err("history entry was not found".to_string());
        }
        fs::read_to_string(file).map_err(|err| err.to_string())
    }

    fn bucket(&self, path: &str) -> PathBuf {
        let encoded = URL_SAFE_NO_PAD.encode(path.as_bytes());
        if encoded.len() <= 200 {
            return self.root.join(encoded);
        }
        let digest = Sha256::digest(path.as_bytes());
        let hex: String = digest.iter().map(|byte| format!("{byte:02x}")).collect();
        self.root.join(format!("sha256-{hex}"))
    }
}

fn next_id(dir: &Path) -> String {
    let millis = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis())
        .unwrap_or(0);
    let mut extra = 0u32;
    loop {
        let id = if extra == 0 {
            format!("{millis}")
        } else {
            format!("{millis}{extra:02}")
        };
        if !dir.join(&id).exists() {
            return id;
        }
        extra += 1;
    }
}

fn prune(dir: &Path) -> Result<(), String> {
    let mut entries = snapshot_ids(dir)?;
    if entries.len() <= MAX_SNAPSHOTS {
        return Ok(());
    }
    entries.sort_by(|left, right| left.saved_at.cmp(&right.saved_at).then(left.id.cmp(&right.id)));
    let extra = entries.len() - MAX_SNAPSHOTS;
    for entry in entries.into_iter().take(extra) {
        fs::remove_file(dir.join(entry.id)).map_err(|err| err.to_string())?;
    }
    Ok(())
}

fn snapshot_ids(dir: &Path) -> Result<Vec<HistoryEntry>, String> {
    let mut entries = Vec::new();
    for item in fs::read_dir(dir).map_err(|err| err.to_string())? {
        let item = item.map_err(|err| err.to_string())?;
        let name = item.file_name().to_string_lossy().into_owned();
        if !valid_snapshot_id(&name) || !item.path().is_file() {
            continue;
        }
        let saved_at = name.chars().take(13).collect::<String>().parse().unwrap_or(0);
        entries.push(HistoryEntry { id: name, saved_at });
    }
    Ok(entries)
}

fn valid_snapshot_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 20 && id.chars().all(|ch| ch.is_ascii_digit())
}
