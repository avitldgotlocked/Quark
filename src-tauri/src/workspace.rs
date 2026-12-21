use regex::Regex;
use serde::Serialize;
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
#[cfg(windows)]
use std::os::windows::process::CommandExt;

const SKIPPED_DIRS: &[&str] = &[".git", "node_modules"];

const MAX_SEARCH_MATCHES: usize = 200;
const MAX_SEARCH_FILE_BYTES: u64 = 1_000_000;
const MAX_LISTED_FILES: usize = 5_000;
const MAX_PATTERN_CHARS: usize = 200;
const MAX_PREVIEW_BYTES: u64 = 20_000_000;
const MAX_OPEN_BYTES: u64 = 8_000_000;
const MAX_IMPORT_ENTRIES: usize = 200;
const MAX_IMPORT_FILES: usize = 2_000;
const MAX_IMPORT_BYTES: u64 = 512 * 1024 * 1024;

#[derive(Debug, Clone, Copy)]
pub struct MatchOptions {
    pub case_sensitive: bool,
    pub whole_word: bool,
    pub regex: bool,
}

impl Default for MatchOptions {
    fn default() -> Self {
        Self {
            case_sensitive: true,
            whole_word: false,
            regex: false,
        }
    }
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchMatch {
    pub path: String,
    pub line: u32,
    pub preview: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileStamp {
    pub modified_ms: u64,
    pub size: u64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReplaceMatch {
    pub path: String,
    pub line: u32,
    pub preview: String,
}

#[derive(Debug, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ImportResult {
    pub paths: Vec<String>,
    pub errors: Vec<String>,
}

#[derive(Debug, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ReplaceResult {
    pub files: u32,
    pub replacements: u32,
    pub skipped: u32,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DirEntry {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
}

#[derive(Debug, Default, Clone)]
pub struct Workspace {
    root: Option<PathBuf>,
    extra_files: Vec<PathBuf>,
}

impl Workspace {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn allow_file(&mut self, path: &Path) -> Result<String, String> {
        if path.is_dir() {
            return Err("That path is a folder.".into());
        }
        if !path.is_file() {
            return Err("That file could not be opened.".into());
        }
        let canonical = strip_verbatim(path.canonicalize().map_err(|err| err.to_string())?);
        if !self.extra_files.iter().any(|item| same_path(item, &canonical)) {
            self.extra_files.push(canonical.clone());
        }
        Ok(canonical.to_string_lossy().into_owned())
    }

    pub fn set_root(&mut self, path: &Path) -> Result<Vec<DirEntry>, String> {
        if !path.is_dir() {
            return Err(format!("not a directory: {}", path.display()));
        }
        let canonical = strip_verbatim(path.canonicalize().map_err(|err| err.to_string())?);
        let entries = list_directory(&canonical)?;
        self.root = Some(canonical);
        Ok(entries)
    }

    pub fn clear_root(&mut self) {
        self.root = None;
    }

    pub fn list(&self, path: &Path) -> Result<Vec<DirEntry>, String> {
        let root = self.root()?;
        let resolved = resolve_in_workspace(root, path)?;
        list_directory(&resolved)
    }

    pub fn read_confined(&self, path: &Path) -> Result<String, String> {
        let root = self.root()?;
        let resolved = resolve_in_workspace(root, path)?;
        read_limited(&resolved)
    }

    pub fn write_confined(&self, path: &Path, contents: &str) -> Result<(), String> {
        let root = self.root()?;
        let resolved = resolve_in_workspace(root, path)?;
        if resolved.is_dir() {
            return Err("That path is a folder.".into());
        }
        fs::write(&resolved, contents).map_err(|err| err.to_string())
    }

    pub fn read(&self, path: &Path) -> Result<String, String> {
        read_limited(&self.resolve_access(path)?)
    }

    pub fn read_bytes(&self, path: &Path) -> Result<Vec<u8>, String> {
        let resolved = self.resolve_access(path)?;
        if resolved.is_dir() {
            return Err("That path is a folder.".into());
        }
        let metadata = fs::metadata(&resolved).map_err(|err| err.to_string())?;
        if metadata.len() > MAX_PREVIEW_BYTES {
            return Err("That image is larger than 20 MB.".into());
        }
        fs::read(&resolved).map_err(|err| err.to_string())
    }

    pub fn write(&self, path: &Path, contents: &str) -> Result<(), String> {
        let resolved = self.resolve_access(path)?;
        fs::write(&resolved, contents).map_err(|err| err.to_string())
    }

    pub fn create_file(&self, path: &Path) -> Result<String, String> {
        self.create_entry(path, false)
    }

    pub fn create_dir(&self, path: &Path) -> Result<String, String> {
        self.create_entry(path, true)
    }

    pub fn root_path(&self) -> Option<PathBuf> {
        self.root.clone()
    }

    pub fn search(&self, query: &str, options: MatchOptions) -> Result<Vec<SearchMatch>, String> {
        if query.is_empty() {
            return Ok(Vec::new());
        }
        let matcher = compile_matcher(query, options)?;
        let root = self.root()?.to_path_buf();
        let mut matches = Vec::new();
        search_directory(&root, &root, &matcher, &mut matches);
        Ok(matches)
    }

    pub fn list_files(&self) -> Result<Vec<String>, String> {
        let root = self.root()?.to_path_buf();
        let mut files = Vec::new();
        collect_relative(&root, &root, &mut files);
        Ok(files)
    }

    pub fn has_html(&self) -> Result<bool, String> {
        let root = self.root()?.to_path_buf();
        Ok(directory_has_html(&root))
    }

    pub fn rename_path(&self, from: &Path, to: &Path) -> Result<String, String> {
        let root = self.root()?.to_path_buf();
        let source = resolve_entry_in_workspace(&root, from)?;
        let target = resolve_in_workspace(&root, to)?;
        if source == root {
            return Err("cannot rename the workspace root".to_string());
        }
        if target.exists() {
            return Err("already exists".to_string());
        }
        fs::rename(&source, &target).map_err(|err| err.to_string())?;
        Ok(target.to_string_lossy().into_owned())
    }

    pub fn duplicate_path(&self, from: &Path, to: &Path) -> Result<String, String> {
        let root = self.root()?.to_path_buf();
        let source = resolve_in_workspace(&root, from)?;
        let target = resolve_in_workspace(&root, to)?;
        if source == root {
            return Err("cannot duplicate the workspace root".to_string());
        }
        if target.exists() {
            return Err("already exists".to_string());
        }
        copy_tree(&root, &source, &target)?;
        Ok(target.to_string_lossy().into_owned())
    }

    pub fn delete_path(&self, path: &Path) -> Result<(), String> {
        let root = self.root()?.to_path_buf();
        let resolved = resolve_entry_in_workspace(&root, path)?;
        if resolved == root {
            return Err("cannot delete the workspace root".to_string());
        }
        let metadata = fs::symlink_metadata(&resolved).map_err(|err| err.to_string())?;
        if metadata.file_type().is_symlink() {
            fs::remove_file(&resolved)
                .or_else(|_| fs::remove_dir(&resolved))
                .map_err(|err| err.to_string())
        } else if metadata.is_dir() {
            fs::remove_dir_all(&resolved).map_err(|err| err.to_string())
        } else {
            fs::remove_file(&resolved).map_err(|err| err.to_string())
        }
    }

    pub fn import_dropped(&self, sources: &[PathBuf], destination: &Path) -> Result<ImportResult, String> {
        if sources.len() > MAX_IMPORT_ENTRIES {
            return Err("Drop 200 items or fewer.".into());
        }
        let mut budget = ImportBudget { files: 0, bytes: 0 };
        let mut result = ImportResult::default();
        for source in sources {
            match self.import_external(source, destination, &mut budget) {
                Ok(path) => result.paths.push(path),
                Err(error) => result.errors.push(error),
            }
        }
        Ok(result)
    }

    fn import_external(
        &self,
        source: &Path,
        destination_dir: &Path,
        budget: &mut ImportBudget,
    ) -> Result<String, String> {
        let root = self.root()?.to_path_buf();
        let destination_dir = resolve_in_workspace(&root, destination_dir)?;
        if !destination_dir.is_dir() {
            return Err("Drop files onto a folder.".into());
        }
        let name = source
            .file_name()
            .ok_or_else(|| "That item has no name.".to_string())?;
        if name == "." || name == ".." {
            return Err("That name is not allowed.".into());
        }
        let target = resolve_in_workspace(&root, &destination_dir.join(name))?;
        if target.exists() {
            return Err(format!("{} already exists", name.to_string_lossy()));
        }
        let source_canon = strip_verbatim(source.canonicalize().map_err(|_| "That item could not be read.".to_string())?);
        if destination_dir.starts_with(&source_canon) {
            return Err("Cannot drop a folder into itself.".into());
        }
        if let Err(error) = copy_external(&source_canon, &target, budget, true) {
            if target.is_dir() {
                let _ = fs::remove_dir_all(&target);
            } else if target.exists() {
                let _ = fs::remove_file(&target);
            }
            return Err(error);
        }
        Ok(target.to_string_lossy().into_owned())
    }

    pub fn file_stamp(&self, path: &Path) -> Result<FileStamp, String> {
        let resolved = self.resolve_access(path)?;
        let metadata = fs::metadata(&resolved).map_err(|err| err.to_string())?;
        let modified = metadata.modified().map_err(|err| err.to_string())?;
        let modified_ms = modified
            .duration_since(std::time::UNIX_EPOCH)
            .map(|duration| duration.as_millis() as u64)
            .unwrap_or(0);
        Ok(FileStamp {
            modified_ms,
            size: metadata.len(),
        })
    }

    pub fn replace_preview(
        &self,
        query: &str,
        replacement: &str,
        options: MatchOptions,
    ) -> Result<Vec<ReplaceMatch>, String> {
        if query.is_empty() {
            return Ok(Vec::new());
        }
        let matcher = compile_matcher(query, options)?;
        let root = self.root()?.to_path_buf();
        let mut matches = Vec::new();
        replace_walk(&root, &matcher, replacement, &mut matches);
        Ok(matches)
    }

    pub fn replace_apply(
        &self,
        query: &str,
        replacement: &str,
        skip: &[String],
        options: MatchOptions,
    ) -> Result<ReplaceResult, String> {
        if query.is_empty() {
            return Ok(ReplaceResult::default());
        }
        let matcher = compile_matcher(query, options)?;
        let root = self.root()?.to_path_buf();
        let mut skipped_paths = Vec::new();
        for path in skip {
            if let Ok(resolved) = resolve_in_workspace(&root, Path::new(path)) {
                skipped_paths.push(resolved);
            }
        }
        let mut result = ReplaceResult::default();
        let files = collect_text_files(&root, &root);
        for file in files {
            let Ok(text) = fs::read_to_string(&file) else {
                continue;
            };
            if !matcher.regex.is_match(&text) {
                continue;
            }
            if skipped_paths.iter().any(|skipped| skipped == &file) {
                result.skipped += 1;
                continue;
            }
            let count = matcher.regex.find_iter(&text).count() as u32;
            let next = replace_with(&matcher, &text, replacement);
            fs::write(&file, next).map_err(|err| err.to_string())?;
            result.files += 1;
            result.replacements += count;
        }
        Ok(result)
    }

    fn create_entry(&self, path: &Path, directory: bool) -> Result<String, String> {
        let root = self.root()?;
        let resolved = resolve_in_workspace(root, path)?;
        if resolved.exists() {
            return Err("already exists".to_string());
        }
        if directory {
            fs::create_dir(&resolved).map_err(|err| err.to_string())?;
        } else {
            fs::write(&resolved, "").map_err(|err| err.to_string())?;
        }
        Ok(resolved.to_string_lossy().into_owned())
    }

    fn root(&self) -> Result<&Path, String> {
        self.root
            .as_deref()
            .ok_or_else(|| "No workspace open".to_string())
    }

    fn resolve_access(&self, path: &Path) -> Result<PathBuf, String> {
        if let Some(root) = &self.root {
            if let Ok(resolved) = resolve_in_workspace(root, path) {
                return Ok(resolved);
            }
        }
        if path.exists() {
            let canonical = strip_verbatim(path.canonicalize().map_err(|err| err.to_string())?);
            if self.extra_files.iter().any(|item| same_path(item, &canonical)) {
                return Ok(canonical);
            }
        }
        if self.root.is_none() {
            return Err("No workspace open".to_string());
        }
        Err("path is outside the workspace".to_string())
    }
}

fn same_path(left: &Path, right: &Path) -> bool {
    let fold = cfg!(any(windows, target_os = "macos"));
    let normalize = |path: &Path| {
        let text = path.to_string_lossy().replace('\\', "/");
        let text = text.trim_end_matches('/');
        if fold { text.to_lowercase() } else { text.to_string() }
    };
    normalize(left) == normalize(right)
}

fn read_limited(path: &Path) -> Result<String, String> {
    let metadata = fs::metadata(path).map_err(|err| err.to_string())?;
    if metadata.len() > MAX_OPEN_BYTES {
        return Err("File is larger than 8 MB".to_string());
    }
    fs::read_to_string(path).map_err(|err| err.to_string())
}

pub fn resolve_entry_in_workspace(root: &Path, requested: &Path) -> Result<PathBuf, String> {
    let candidate = if requested.is_absolute() {
        requested.to_path_buf()
    } else {
        root.join(requested)
    };
    let is_link = fs::symlink_metadata(&candidate).is_ok_and(|meta| meta.file_type().is_symlink());
    if !is_link {
        return resolve_in_workspace(root, requested);
    }
    let root_canon = root.canonicalize().map_err(|err| err.to_string())?;
    let name = candidate
        .file_name()
        .ok_or_else(|| "path has no file name".to_string())?;
    let parent = candidate
        .parent()
        .ok_or_else(|| "path has no parent".to_string())?
        .canonicalize()
        .map_err(|err| err.to_string())?;
    if !parent.starts_with(&root_canon) {
        return Err("path is outside the workspace".to_string());
    }
    Ok(strip_verbatim(parent.join(name)))
}

pub fn resolve_in_workspace(root: &Path, requested: &Path) -> Result<PathBuf, String> {
    let root_canon = root.canonicalize().map_err(|err| err.to_string())?;
    let candidate = if requested.is_absolute() {
        requested.to_path_buf()
    } else {
        root.join(requested)
    };

    let resolved = if candidate.exists() {
        candidate.canonicalize().map_err(|err| err.to_string())?
    } else {
        let parent = candidate
            .parent()
            .filter(|parent| !parent.as_os_str().is_empty())
            .ok_or_else(|| "path has no parent".to_string())?;
        let name = candidate
            .file_name()
            .ok_or_else(|| "path has no file name".to_string())?;
        if name == "." || name == ".." {
            return Err("path is outside the workspace".to_string());
        }
        parent
            .canonicalize()
            .map_err(|err| err.to_string())?
            .join(name)
    };

    if !resolved.starts_with(&root_canon) {
        return Err("path is outside the workspace".to_string());
    }
    Ok(strip_verbatim(resolved))
}

struct TextMatcher {
    regex: Regex,
    regex_replacement: bool,
}

fn compile_matcher(query: &str, options: MatchOptions) -> Result<TextMatcher, String> {
    if query.chars().count() > MAX_PATTERN_CHARS {
        return Err("pattern is too long".to_string());
    }
    let escaped = if options.regex {
        query.to_string()
    } else {
        regex::escape(query)
    };
    let pattern = if options.whole_word {
        format!(r"\b(?:{escaped})\b")
    } else {
        escaped
    };
    let regex = regex::RegexBuilder::new(&pattern)
        .case_insensitive(!options.case_sensitive)
        .multi_line(true)
        .crlf(true)
        .size_limit(1 << 20)
        .build()
        .map_err(|err| err.to_string())?;
    Ok(TextMatcher {
        regex,
        regex_replacement: options.regex,
    })
}

fn replace_with(matcher: &TextMatcher, text: &str, replacement: &str) -> String {
    if matcher.regex_replacement {
        matcher.regex.replace_all(text, replacement).into_owned()
    } else {
        matcher
            .regex
            .replace_all(text, regex::NoExpand(replacement))
            .into_owned()
    }
}

fn replace_walk(root: &Path, matcher: &TextMatcher, replacement: &str, matches: &mut Vec<ReplaceMatch>) {
    if matches.len() >= MAX_SEARCH_MATCHES {
        return;
    }
    for file in collect_text_files(root, root) {
        if matches.len() >= MAX_SEARCH_MATCHES {
            return;
        }
        let Ok(text) = fs::read_to_string(&file) else {
            continue;
        };
        for (index, line) in text.lines().enumerate() {
            if !matcher.regex.is_match(line) {
                continue;
            }
            let preview: String = replace_with(matcher, line, replacement)
                .trim()
                .chars()
                .take(180)
                .collect();
            matches.push(ReplaceMatch {
                path: file.to_string_lossy().into_owned(),
                line: (index + 1) as u32,
                preview,
            });
            if matches.len() >= MAX_SEARCH_MATCHES {
                return;
            }
        }
    }
}

fn collect_text_files(root: &Path, dir: &Path) -> Vec<PathBuf> {
    let mut files = Vec::new();
    let Ok(entries) = fs::read_dir(dir) else {
        return files;
    };
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        let path = strip_verbatim(entry.path());
        let Ok(canonical) = path.canonicalize() else {
            continue;
        };
        let canonical = strip_verbatim(canonical);
        if !canonical.starts_with(root) {
            continue;
        }
        if canonical.is_dir() {
            if SKIPPED_DIRS.contains(&name.as_str()) || is_symlink(&entry) {
                continue;
            }
            files.extend(collect_text_files(root, &canonical));
            continue;
        }
        let Ok(metadata) = entry.metadata() else {
            continue;
        };
        if metadata.len() > MAX_SEARCH_FILE_BYTES {
            continue;
        }
        files.push(canonical);
    }
    files
}

fn is_symlink(entry: &fs::DirEntry) -> bool {
    entry.file_type().map(|kind| kind.is_symlink()).unwrap_or(true)
}

fn directory_has_html(dir: &Path) -> bool {
    let Ok(entries) = fs::read_dir(dir) else {
        return false;
    };
    for entry in entries.flatten() {
        let name = entry.file_name();
        let name = name.to_string_lossy();
        if entry.path().is_dir() {
            if SKIPPED_DIRS.iter().any(|skip| name.eq_ignore_ascii_case(skip)) || is_symlink(&entry) {
                continue;
            }
            if directory_has_html(&entry.path()) {
                return true;
            }
        } else if is_html_name(&name) {
            return true;
        }
    }
    false
}

fn is_html_name(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    lower.ends_with(".html") || lower.ends_with(".htm")
}

fn collect_relative(root: &Path, dir: &Path, files: &mut Vec<String>) {
    if files.len() >= MAX_LISTED_FILES {
        return;
    }
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        if files.len() >= MAX_LISTED_FILES {
            return;
        }
        let name = entry.file_name().to_string_lossy().into_owned();
        let path = strip_verbatim(entry.path());
        let Ok(canonical) = path.canonicalize() else {
            continue;
        };
        let canonical = strip_verbatim(canonical);
        if !canonical.starts_with(root) {
            continue;
        }
        if canonical.is_dir() {
            if SKIPPED_DIRS.contains(&name.as_str()) || is_symlink(&entry) {
                continue;
            }
            collect_relative(root, &canonical, files);
            continue;
        }
        let relative = canonical
            .strip_prefix(root)
            .unwrap_or(canonical.as_path())
            .to_string_lossy()
            .replace('\\', "/");
        files.push(relative);
    }
}

fn copy_external(
    source: &Path,
    destination: &Path,
    budget: &mut ImportBudget,
    top: bool,
) -> Result<(), String> {
    let metadata = fs::symlink_metadata(source).map_err(|err| err.to_string())?;
    if metadata.file_type().is_symlink() {
        if top {
            return Err("Links are not copied.".into());
        }
        return Ok(());
    }
    if budget.files >= MAX_IMPORT_FILES {
        return Err("That drop has too many files.".into());
    }
    if metadata.is_dir() {
        fs::create_dir(destination).map_err(|err| err.to_string())?;
        budget.files += 1;
        for entry in fs::read_dir(source).map_err(|err| err.to_string())? {
            let entry = entry.map_err(|err| err.to_string())?;
            copy_external(&entry.path(), &destination.join(entry.file_name()), budget, false)?;
        }
        return Ok(());
    }
    if metadata.len() > MAX_IMPORT_BYTES || budget.bytes.saturating_add(metadata.len()) > MAX_IMPORT_BYTES {
        return Err("That file is too large.".into());
    }
    budget.bytes += metadata.len();
    budget.files += 1;
    fs::copy(source, destination)
        .map(|_| ())
        .map_err(|err| err.to_string())
}

struct ImportBudget {
    files: usize,
    bytes: u64,
}

fn copy_tree(root: &Path, source: &Path, destination: &Path) -> Result<(), String> {
    let source = strip_verbatim(source.canonicalize().map_err(|err| err.to_string())?);
    if !source.starts_with(root) {
        return Err("path is outside the workspace".to_string());
    }
    if source.is_dir() {
        fs::create_dir(destination).map_err(|err| err.to_string())?;
        for entry in fs::read_dir(&source).map_err(|err| err.to_string())? {
            let entry = entry.map_err(|err| err.to_string())?;
            if is_symlink(&entry) && entry.path().is_dir() {
                continue;
            }
            copy_tree(root, &entry.path(), &destination.join(entry.file_name()))?;
        }
        Ok(())
    } else {
        fs::copy(&source, destination)
            .map(|_| ())
            .map_err(|err| err.to_string())
    }
}

fn search_directory(root: &Path, dir: &Path, matcher: &TextMatcher, matches: &mut Vec<SearchMatch>) {
    if matches.len() >= MAX_SEARCH_MATCHES {
        return;
    }
    let entries = match fs::read_dir(dir) {
        Ok(entries) => entries,
        Err(_) => return,
    };
    for entry in entries.flatten() {
        if matches.len() >= MAX_SEARCH_MATCHES {
            return;
        }
        let name = entry.file_name().to_string_lossy().into_owned();
        let path = strip_verbatim(entry.path());
        let Ok(canonical) = path.canonicalize() else {
            continue;
        };
        let canonical = strip_verbatim(canonical);
        if !canonical.starts_with(root) {
            continue;
        }
        if canonical.is_dir() {
            if SKIPPED_DIRS.contains(&name.as_str()) || is_symlink(&entry) {
                continue;
            }
            search_directory(root, &canonical, matcher, matches);
            continue;
        }
        let Ok(metadata) = entry.metadata() else {
            continue;
        };
        if metadata.len() > MAX_SEARCH_FILE_BYTES {
            continue;
        }
        let Ok(text) = fs::read_to_string(&canonical) else {
            continue;
        };
        for (index, line) in text.lines().enumerate() {
            if !matcher.regex.is_match(line) {
                continue;
            }
            let preview: String = line.trim().chars().take(180).collect();
            matches.push(SearchMatch {
                path: path.to_string_lossy().into_owned(),
                line: (index + 1) as u32,
                preview,
            });
            if matches.len() >= MAX_SEARCH_MATCHES {
                return;
            }
        }
    }
}

fn list_directory(path: &Path) -> Result<Vec<DirEntry>, String> {
    let mut entries = Vec::new();
    for entry in fs::read_dir(path).map_err(|err| err.to_string())? {
        let entry = entry.map_err(|err| err.to_string())?;
        let name = entry.file_name().to_string_lossy().into_owned();
        if SKIPPED_DIRS.contains(&name.as_str()) {
            continue;
        }
        let child = strip_verbatim(entry.path());
        entries.push(DirEntry {
            is_dir: child.is_dir(),
            path: child.to_string_lossy().into_owned(),
            name,
        });
    }
    entries.sort_by(|left, right| {
        right
            .is_dir
            .cmp(&left.is_dir)
            .then_with(|| left.name.to_lowercase().cmp(&right.name.to_lowercase()))
            .then_with(|| left.name.cmp(&right.name))
    });
    Ok(entries)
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

pub fn format_rust(source: &str) -> Result<String, String> {
    let mut command = Command::new(rustfmt_program());
    command
        .args(["--edition", "2021", "--emit", "stdout"])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    #[cfg(windows)]
    command.creation_flags(0x08000000);
    let mut child = command
        .spawn()
        .map_err(|err| format!("failed to run rustfmt: {err}"))?;

    {
        let mut stdin = child
            .stdin
            .take()
            .ok_or_else(|| "rustfmt stdin is missing".to_string())?;
        stdin
            .write_all(source.as_bytes())
            .map_err(|err| err.to_string())?;
    }

    let output = child.wait_with_output().map_err(|err| err.to_string())?;
    if !output.status.success() {
        let err = String::from_utf8_lossy(&output.stderr);
        return Err(format!("rustfmt failed: {err}"));
    }
    String::from_utf8(output.stdout).map_err(|err| err.to_string())
}

fn rustfmt_program() -> PathBuf {
    let exe_name = if cfg!(windows) {
        "rustfmt.exe"
    } else {
        "rustfmt"
    };
    if let Some(path) = search_path(exe_name) {
        return path;
    }
    let mut homes = Vec::new();
    if let Ok(cargo_home) = std::env::var("CARGO_HOME") {
        homes.push(PathBuf::from(cargo_home).join("bin"));
    }
    if let Ok(profile) = std::env::var("USERPROFILE").or_else(|_| std::env::var("HOME")) {
        homes.push(PathBuf::from(profile).join(".cargo").join("bin"));
    }
    for dir in homes {
        let candidate = dir.join(exe_name);
        if candidate.is_file() {
            return candidate;
        }
    }
    PathBuf::from("rustfmt")
}

fn search_path(file_name: &str) -> Option<PathBuf> {
    let paths = std::env::var_os("PATH")?;
    for dir in std::env::split_paths(&paths) {
        let candidate = dir.join(file_name);
        if candidate.is_file() {
            return Some(candidate);
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scratch(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("quark-test-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir.canonicalize().unwrap()
    }

    #[cfg(unix)]
    #[test]
    fn deleting_a_link_keeps_its_target() {
        let root = scratch("delete-link");
        fs::create_dir(root.join("src")).unwrap();
        fs::write(root.join("src/main.rs"), "fn main() {}").unwrap();
        std::os::unix::fs::symlink(root.join("src"), root.join("link")).unwrap();
        let mut workspace = Workspace::new();
        workspace.set_root(&root).unwrap();
        workspace.delete_path(&root.join("link")).unwrap();
        assert!(!root.join("link").exists());
        assert!(root.join("src/main.rs").is_file());
        fs::remove_dir_all(&root).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn walks_survive_a_link_loop() {
        let root = scratch("loop");
        fs::write(root.join("page.txt"), "needle").unwrap();
        std::os::unix::fs::symlink(&root, root.join("loop")).unwrap();
        let mut workspace = Workspace::new();
        workspace.set_root(&root).unwrap();
        let found = workspace.search("needle", MatchOptions::default()).unwrap();
        assert_eq!(found.len(), 1);
        assert_eq!(workspace.list_files().unwrap(), vec!["page.txt".to_string()]);
        assert!(!workspace.has_html().unwrap());
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn replace_anchors_match_the_preview() {
        let root = scratch("anchors");
        fs::write(root.join("a.txt"), "foo one\r\nfoo two\r\n").unwrap();
        let mut workspace = Workspace::new();
        workspace.set_root(&root).unwrap();
        let options = MatchOptions { case_sensitive: true, whole_word: false, regex: true };
        let preview = workspace.replace_preview("^foo", "bar", options).unwrap();
        assert_eq!(preview.len(), 2);
        let result = workspace.replace_apply("^foo", "bar", &[], options).unwrap();
        assert_eq!(result.replacements, 2);
        assert_eq!(fs::read_to_string(root.join("a.txt")).unwrap(), "bar one\r\nbar two\r\n");
        let ending = workspace.replace_apply("two$", "2", &[], options).unwrap();
        assert_eq!(ending.replacements, 1);
        fs::remove_dir_all(&root).unwrap();
    }
}
