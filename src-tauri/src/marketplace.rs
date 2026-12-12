use std::io::Read;
use std::time::Duration;

use reqwest::redirect::Policy;
use serde::Deserialize;
use serde_json::Value;
use sha2::{Digest, Sha256};

use crate::extensions::{valid_extension_id, ExtensionStore};

const ORIGIN: &str = "https://extensions.quarkcode.xyz";
const HOST: &str = "extensions.quarkcode.xyz";
const JSON_LIMIT: usize = 2_000_000;
const PACKAGE_LIMIT: usize = 32_000_000;

#[derive(Deserialize)]
struct DownloadInfo {
    #[serde(rename = "downloadUrl")]
    download_url: String,
    sha256: String,
}

pub fn catalogue_url_allowed(value: &str) -> bool {
    let Ok(url) = reqwest::Url::parse(value) else {
        return false;
    };
    url.scheme() == "https"
        && url.host_str() == Some(HOST)
        && url.port().is_none()
        && (url.path().starts_with("/extensions") || url.path().starts_with("/packages/"))
        && !url.path().contains("..")
}

pub fn package_url_allowed(value: &str) -> bool {
    let Ok(url) = reqwest::Url::parse(value) else {
        return false;
    };
    catalogue_url_allowed(value)
        && url.path().starts_with("/packages/")
        && url.path().to_ascii_lowercase().ends_with(".zip")
}

pub fn verify_sha256(bytes: &[u8], expected: &str) -> Result<(), String> {
    let expected = expected.trim().to_ascii_lowercase();
    if expected.len() != 64 || !expected.chars().all(|ch| ch.is_ascii_hexdigit()) {
        return Err("catalogue checksum is not valid".to_string());
    }
    let actual = hex_sha256(bytes);
    if actual != expected {
        return Err("downloaded package does not match its checksum".to_string());
    }
    Ok(())
}

pub fn search_catalogue(query: &str, page: u32) -> Result<Value, String> {
    let text: String = query.trim().chars().take(80).collect();
    let page = page.clamp(1, 10_000);
    let mut url = reqwest::Url::parse(&format!("{ORIGIN}/extensions")).map_err(|err| err.to_string())?;
    url.query_pairs_mut()
        .append_pair("q", &text)
        .append_pair("limit", "30")
        .append_pair("page", &page.to_string());
    let bytes = get_limited(&url, JSON_LIMIT)?;
    serde_json::from_slice(&bytes).map_err(|err| err.to_string())
}

pub fn extension_details(id: &str) -> Result<Value, String> {
    if !valid_extension_id(id) {
        return Err("extension was not found".to_string());
    }
    let url = reqwest::Url::parse(&format!("{ORIGIN}/extensions/{id}")).map_err(|err| err.to_string())?;
    let bytes = get_limited(&url, JSON_LIMIT)?;
    serde_json::from_slice(&bytes).map_err(|err| err.to_string())
}

pub fn install_from_catalogue(store: &ExtensionStore, id: &str) -> Result<String, String> {
    if !valid_extension_id(id) {
        return Err("extension was not found".to_string());
    }
    let info_url = reqwest::Url::parse(&format!("{ORIGIN}/extensions/{id}/download")).map_err(|err| err.to_string())?;
    let info_bytes = get_limited(&info_url, JSON_LIMIT)?;
    let info: DownloadInfo = serde_json::from_slice(&info_bytes).map_err(|err| err.to_string())?;
    if !package_url_allowed(&info.download_url) {
        return Err("catalogue download URL was refused".to_string());
    }
    let package_url = reqwest::Url::parse(&info.download_url).map_err(|err| err.to_string())?;
    let bytes = get_limited(&package_url, PACKAGE_LIMIT)?;
    verify_sha256(&bytes, &info.sha256)?;
    let path = std::env::temp_dir().join(format!("quark-market-{}-{id}.zip", std::process::id()));
    std::fs::write(&path, &bytes).map_err(|err| err.to_string())?;
    let installed = store.install(&path);
    let _ = std::fs::remove_file(&path);
    let installed = installed?;
    if installed != id {
        let _ = store.remove(&installed);
        return Err("the package id does not match the catalogue".to_string());
    }
    Ok(installed)
}

fn get_limited(url: &reqwest::Url, limit: usize) -> Result<Vec<u8>, String> {
    if !catalogue_url_allowed(url.as_str()) {
        return Err("catalogue URL was refused".to_string());
    }
    let response = http_client()?
        .get(url.clone())
        .send()
        .map_err(|err| err.to_string())?
        .error_for_status()
        .map_err(|err| err.to_string())?;
    let mut body = Vec::new();
    response
        .take(limit as u64 + 1)
        .read_to_end(&mut body)
        .map_err(|err| err.to_string())?;
    if body.len() > limit {
        return Err("marketplace response is too large".to_string());
    }
    Ok(body)
}

fn http_client() -> Result<reqwest::blocking::Client, String> {
    reqwest::blocking::Client::builder()
        .user_agent("Quark")
        .connect_timeout(Duration::from_secs(20))
        .redirect(Policy::custom(|attempt| {
            if catalogue_url_allowed(attempt.url().as_str()) {
                attempt.follow()
            } else {
                attempt.error(std::io::Error::other("marketplace redirect left the catalogue"))
            }
        }))
        .build()
        .map_err(|err| err.to_string())
}

fn hex_sha256(bytes: &[u8]) -> String {
    Sha256::digest(bytes).iter().map(|byte| format!("{byte:02x}")).collect()
}
