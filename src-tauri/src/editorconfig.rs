use serde::Serialize;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct EditorConfig {
    pub indent_style: Option<String>,
    pub indent_size: Option<u32>,
    pub tab_width: Option<u32>,
}

pub fn parse_editorconfig(text: &str) -> EditorConfig {
    let mut in_star = false;
    let mut saw_section = false;
    let mut indent_size_uses_tab = false;
    let mut config = EditorConfig::default();
    for raw in text.lines() {
        let line = strip_comment(raw).trim();
        if line.is_empty() {
            continue;
        }
        if line.starts_with('[') && line.ends_with(']') {
            in_star = line == "[*]";
            saw_section = true;
            continue;
        }
        if saw_section && !in_star {
            continue;
        }
        let Some((key, value)) = line.split_once('=') else {
            continue;
        };
        let key = key.trim().to_ascii_lowercase();
        let value = value.trim().to_ascii_lowercase();
        match key.as_str() {
            "indent_style" if value == "tab" || value == "space" => {
                config.indent_style = Some(value);
            }
            "indent_size" if value == "tab" => indent_size_uses_tab = true,
            "indent_size" => {
                indent_size_uses_tab = false;
                if let Some(size) = parse_size(&value) {
                    config.indent_size = Some(size);
                }
            }
            "tab_width" => {
                if let Some(size) = parse_size(&value) {
                    config.tab_width = Some(size);
                }
            }
            _ => {}
        }
    }
    if indent_size_uses_tab {
        config.indent_size = config.tab_width;
    }
    config
}

fn strip_comment(line: &str) -> &str {
    let mut quote = false;
    for (index, ch) in line.char_indices() {
        if ch == '"' {
            quote = !quote;
        } else if !quote && (ch == '#' || ch == ';') {
            return &line[..index];
        }
    }
    line
}

fn parse_size(value: &str) -> Option<u32> {
    let size = value.parse().ok()?;
    (1..=8).contains(&size).then_some(size)
}
