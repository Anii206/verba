use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use wasm_bindgen::prelude::*;

#[derive(Debug, Clone, Deserialize, Serialize, PartialEq, Eq)]
pub enum RequirementStatus {
    Confirmed,
    Unclear,
    Missing,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct DraftRequirement {
    pub title: String,
    pub category: String,
    pub status: RequirementStatus,
    #[serde(default)]
    pub quote: String,
    #[serde(default)]
    pub note: String,
    #[serde(default)]
    pub summary: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(untagged)]
enum DraftInput {
    Wrapped {
        requirements: Vec<DraftRequirement>,
    },
    List(Vec<DraftRequirement>),
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct VerifiedRequirement {
    pub title: String,
    pub category: String,
    pub status: RequirementStatus,
    pub original_status: RequirementStatus,
    pub quote: String,
    pub note: String,
    pub quote_verified: bool,
    pub span: Option<[usize; 2]>,
    pub match_score: f64,
    pub numeric_mismatch: bool,
    pub downgraded_by_guardrail: bool,
    pub guardrail_reason: Option<String>,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct VerificationSummary {
    pub total_requirements: usize,
    pub confirmed_count: usize,
    pub unclear_count: usize,
    pub missing_count: usize,
    pub verified_quote_count: usize,
    pub downgraded_count: usize,
}

#[derive(Debug, Clone, Serialize)]
pub struct VerificationOutput {
    pub requirements: Vec<VerifiedRequirement>,
    pub summary: VerificationSummary,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct VagueTermMatch {
    pub term: String,
    pub normalized_term: String,
    pub category: String,
    pub span: [usize; 2],
    pub prompt: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct VagueScanOutput {
    pub terms: Vec<VagueTermMatch>,
    pub count: usize,
}

#[derive(Debug, Clone, Deserialize, Serialize, PartialEq, Eq)]
pub struct ContradictionMatch {
    pub category: String,
    pub quote_a: String,
    pub span_a: [usize; 2],
    pub quote_b: String,
    pub span_b: [usize; 2],
    pub explanation: String,
    pub suggested_question: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct ContradictionScanOutput {
    pub contradictions: Vec<ContradictionMatch>,
    pub count: usize,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(untagged)]
enum VerifiedInput {
    Wrapped {
        requirements: Vec<VerifiedRequirementInput>,
    },
    List(Vec<VerifiedRequirementInput>),
}

#[derive(Debug, Clone, Deserialize)]
struct VerifiedRequirementInput {
    pub status: RequirementStatus,
    #[serde(default)]
    pub downgraded_by_guardrail: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(untagged)]
enum DeliverableInput {
    Text(String),
    Item { text: String },
}

impl DeliverableInput {
    fn as_text(&self) -> &str {
        match self {
            DeliverableInput::Text(s) => s,
            DeliverableInput::Item { text } => text,
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
struct BriefInput {
    #[serde(default)]
    pub goal: String,
    #[serde(default)]
    pub target_users: String,
    #[serde(default)]
    pub scope: String,
    #[serde(default)]
    pub deliverables: Vec<DeliverableInput>,
    #[serde(default)]
    pub timeline: String,
    #[serde(default)]
    pub content_ownership: String,
    #[serde(default)]
    pub acceptance_criteria: String,
}

#[derive(Debug, Clone, Deserialize, Serialize, PartialEq, Eq)]
pub struct ReadinessOutput {
    pub score: u8,
    pub confirmed: usize,
    pub unclear: usize,
    pub missing: usize,
    pub downgraded: usize,
    pub tbc_fields: usize,
    pub blocking_unknowns: usize,
}

struct NormalizedText {
    chars: Vec<char>,
    spans: Vec<(usize, usize)>,
}

fn canonicalize_char(ch: char) -> char {
    match ch {
        '‘' | '’' | '‚' | '‛' => '\'',
        '“' | '”' | '„' | '‟' => '"',
        '–' | '—' | '−' => '-',
        _ => ch,
    }
}

fn is_outer_punct(ch: char) -> bool {
    matches!(
        ch,
        '"' | '\''
            | '.'
            | ','
            | ';'
            | ':'
            | '!'
            | '?'
            | '('
            | ')'
            | '['
            | ']'
            | '{'
            | '}'
            | '-'
            | '…'
            | '•'
            | '*'
            | '/'
            | '\\'
            | '|'
            | '<'
            | '>'
            | '`'
    )
}

fn normalize_with_utf16_map(input: &str) -> NormalizedText {
    let mut chars = Vec::with_capacity(input.len());
    let mut spans = Vec::with_capacity(input.len());
    let mut utf16_pos = 0usize;
    let mut pending_space_span: Option<(usize, usize)> = None;

    for raw_ch in input.chars() {
        let ch_utf16_len = raw_ch.len_utf16();
        let ch_start = utf16_pos;
        let ch_end = utf16_pos + ch_utf16_len;
        utf16_pos = ch_end;

        if raw_ch.is_whitespace() {
            if !chars.is_empty() && pending_space_span.is_none() {
                pending_space_span = Some((ch_start, ch_end));
            }
            continue;
        }

        if let Some(space_span) = pending_space_span.take() {
            chars.push(' ');
            spans.push(space_span);
        }

        let mapped = canonicalize_char(raw_ch);
        for lower_ch in mapped.to_lowercase() {
            chars.push(lower_ch);
            spans.push((ch_start, ch_end));
        }
    }

    NormalizedText { chars, spans }
}

fn normalize_quote_chars(quote: &str) -> Vec<char> {
    let mut norm = normalize_with_utf16_map(quote).chars;
    while let Some(&first) = norm.first() {
        if first.is_whitespace() || is_outer_punct(first) {
            norm.remove(0);
        } else {
            break;
        }
    }
    while let Some(&last) = norm.last() {
        if last.is_whitespace() || is_outer_punct(last) {
            norm.pop();
        } else {
            break;
        }
    }
    norm
}

fn find_verbatim_utf16_span(original_text: &str, quote: &str) -> Option<[usize; 2]> {
    let needle = normalize_quote_chars(quote);
    if needle.is_empty() {
        return None;
    }

    let haystack = normalize_with_utf16_map(original_text);
    if needle.len() > haystack.chars.len() {
        return None;
    }

    let starts_alnum = needle.first().is_some_and(|c| c.is_alphanumeric());
    let ends_alnum = needle.last().is_some_and(|c| c.is_alphanumeric());

    let mut fallback_match: Option<[usize; 2]> = None;

    for idx in 0..=(haystack.chars.len() - needle.len()) {
        if haystack.chars[idx..idx + needle.len()] == needle[..] {
            let start_ok = !starts_alnum
                || idx == 0
                || !haystack.chars[idx - 1].is_alphanumeric();
            let end_idx = idx + needle.len();
            let end_ok = !ends_alnum
                || end_idx == haystack.chars.len()
                || !haystack.chars[end_idx].is_alphanumeric();

            let utf16_start = haystack.spans[idx].0;
            let utf16_end = haystack.spans[end_idx - 1].1;

            if start_ok && end_ok {
                return Some([utf16_start, utf16_end]);
            }
            if fallback_match.is_none() && !starts_alnum && !ends_alnum {
                fallback_match = Some([utf16_start, utf16_end]);
            }
        }
    }

    fallback_match
}

fn extract_meaningful_tokens(text: &str) -> Vec<String> {
    const STOPWORDS: &[&str] = &[
        "a", "an", "the", "and", "or", "but", "for", "with", "that", "this", "from", "into",
        "on", "in", "at", "by", "to", "of", "as", "is", "are", "was", "were", "be", "been",
        "have", "has", "had", "can", "could", "will", "would", "should", "may", "might",
        "need", "want", "make", "build", "create", "your", "our", "their", "its", "we", "you",
        "they", "it",
    ];
    let stopwords: HashSet<&str> = STOPWORDS.iter().copied().collect();

    let mut seen = HashSet::new();
    let mut tokens = Vec::new();

    for raw in text.split(|c: char| !c.is_alphanumeric()) {
        let lower: String = raw
            .chars()
            .map(canonicalize_char)
            .collect::<String>()
            .to_lowercase();
        if lower.len() >= 2 && !stopwords.contains(lower.as_str()) && seen.insert(lower.clone()) {
            tokens.push(lower);
        }
    }

    tokens
}

fn tokens_match(a: &str, b: &str) -> bool {
    if a == b {
        return true;
    }
    let a_stem = a.trim_end_matches('s');
    let b_stem = b.trim_end_matches('s');
    a_stem.len() >= 4 && a_stem == b_stem
}

fn compute_token_overlap_score(original_text: &str, quote: &str) -> f64 {
    if quote.trim().is_empty() {
        return 0.0;
    }
    let source_tokens = extract_meaningful_tokens(original_text);
    let quote_tokens = extract_meaningful_tokens(quote);
    if source_tokens.is_empty() || quote_tokens.is_empty() {
        return 0.0;
    }

    let matched = quote_tokens
        .iter()
        .filter(|qt| source_tokens.iter().any(|st| tokens_match(qt, st)))
        .count();

    let raw = matched as f64 / quote_tokens.len() as f64;
    (raw * 100.0).round() / 100.0
}

#[derive(Debug, Clone)]
struct NumericToken {
    raw: String,
    value_norm: String,
    currency: Option<&'static str>,
    unit: Option<String>,
}

fn currency_from_symbol(ch: char) -> Option<&'static str> {
    match ch {
        '₹' => Some("inr"),
        '$' => Some("usd"),
        '€' => Some("eur"),
        '£' => Some("gbp"),
        _ => None,
    }
}

fn currency_from_word(word_lower: &str) -> Option<&'static str> {
    match word_lower {
        "inr" | "rs" | "rs." | "rupees" | "rupee" => Some("inr"),
        "usd" | "dollars" | "dollar" => Some("usd"),
        "eur" | "euros" | "euro" => Some("eur"),
        "gbp" | "pounds" | "pound" => Some("gbp"),
        _ => None,
    }
}

fn normalize_count_unit(word_lower: &str) -> Option<&'static str> {
    match word_lower {
        "day" | "days" => Some("day"),
        "week" | "weeks" => Some("week"),
        "month" | "months" => Some("month"),
        "year" | "years" => Some("year"),
        "hour" | "hours" | "hr" | "hrs" => Some("hour"),
        "minute" | "minutes" | "min" | "mins" => Some("minute"),
        "page" | "pages" => Some("page"),
        "screen" | "screens" => Some("screen"),
        "user" | "users" => Some("user"),
        "seat" | "seats" => Some("seat"),
        "item" | "items" => Some("item"),
        "product" | "products" => Some("product"),
        "milestone" | "milestones" => Some("milestone"),
        "sprint" | "sprints" => Some("sprint"),
        "revision" | "revisions" => Some("revision"),
        "integration" | "integrations" => Some("integration"),
        "endpoint" | "endpoints" => Some("endpoint"),
        "deliverable" | "deliverables" => Some("deliverable"),
        _ => None,
    }
}

fn format_numeric_value(val: f64) -> String {
    if (val - val.round()).abs() < 1e-6 {
        format!("{}", val.round() as u64)
    } else {
        let s = format!("{val:.4}");
        s.trim_end_matches('0').trim_end_matches('.').to_string()
    }
}

fn extract_numeric_tokens(text: &str) -> Vec<NumericToken> {
    let chars = collect_char_info(text);
    let mut tokens = Vec::new();
    let mut i = 0usize;

    while i < chars.len() {
        let mut raw_start_idx = i;
        let mut currency: Option<&'static str> = None;

        // Check symbol currency immediately before digits (e.g. ₹45k, $18,000)
        if let Some(sym_cur) = currency_from_symbol(chars[i].ch) {
            let mut j = i + 1;
            while j < chars.len() && chars[j].ch == ' ' {
                j += 1;
            }
            if j < chars.len() && chars[j].ch.is_ascii_digit() {
                currency = Some(sym_cur);
                raw_start_idx = i;
                i = j;
            } else {
                i += 1;
                continue;
            }
        } else if chars[i].ch.is_ascii_alphabetic() {
            // Check word currency prefix like "Rs 45000" or "INR 45,000"
            let start_ok = i == 0 || !chars[i - 1].ch.is_alphanumeric();
            if start_ok {
                let mut w_end = i;
                while w_end < chars.len()
                    && (chars[w_end].ch.is_ascii_alphabetic() || chars[w_end].ch == '.')
                {
                    w_end += 1;
                }
                let w_slice =
                    text[chars[i].byte_start..chars[w_end - 1].byte_end].to_lowercase();
                if let Some(word_cur) = currency_from_word(&w_slice) {
                    let mut j = w_end;
                    while j < chars.len() && chars[j].ch == ' ' {
                        j += 1;
                    }
                    if j > w_end && j < chars.len() && chars[j].ch.is_ascii_digit() {
                        currency = Some(word_cur);
                        raw_start_idx = i;
                        i = j;
                    } else {
                        i = w_end;
                        continue;
                    }
                } else {
                    i = w_end;
                    continue;
                }
            } else {
                i += 1;
                continue;
            }
        } else if !chars[i].ch.is_ascii_digit() {
            i += 1;
            continue;
        }

        // Ignore numbers embedded in identifiers (v1, B2B) or timestamps/dates (12/29, 7:15)
        if currency.is_none() && i > 0 {
            let prev = chars[i - 1].ch;
            if prev.is_ascii_alphabetic() || prev == ':' || prev == '/' {
                while i < chars.len()
                    && (chars[i].ch.is_ascii_digit()
                        || chars[i].ch == ','
                        || chars[i].ch == '.')
                {
                    i += 1;
                }
                continue;
            }
        }

        let mut num_end = i;
        while num_end < chars.len()
            && (chars[num_end].ch.is_ascii_digit()
                || chars[num_end].ch == ','
                || chars[num_end].ch == '.')
        {
            num_end += 1;
        }
        while num_end > i && matches!(chars[num_end - 1].ch, '.' | ',') {
            num_end -= 1;
        }
        if num_end == i {
            i += 1;
            continue;
        }

        // Skip if followed directly by :, /, or alphabetic identifier (except k/K/m/M)
        if num_end < chars.len() && matches!(chars[num_end].ch, ':' | '/') {
            i = num_end + 1;
            continue;
        }

        let num_str: String = chars[i..num_end]
            .iter()
            .filter(|c| c.ch != ',')
            .map(|c| c.ch)
            .collect();
        let Ok(mut val) = num_str.parse::<f64>() else {
            i = num_end;
            continue;
        };

        let mut raw_end_idx = num_end;
        let mut had_multiplier = false;
        let mut unit: Option<String> = None;

        if num_end < chars.len() {
            let next_ch = chars[num_end].ch;
            if matches!(next_ch, 'k' | 'K' | 'm' | 'M') {
                let after = num_end + 1;
                if after == chars.len() || !chars[after].ch.is_alphanumeric() {
                    val *= if matches!(next_ch, 'k' | 'K') {
                        1_000.0
                    } else {
                        1_000_000.0
                    };
                    had_multiplier = true;
                    raw_end_idx = after;
                }
            } else if next_ch == '%' {
                unit = Some("%".to_string());
                raw_end_idx = num_end + 1;
            } else if next_ch.is_ascii_alphabetic() {
                // e.g. "2d" or "v2" -> skip ambiguous alphanumeric attach
                i = num_end + 1;
                continue;
            }
        }

        // Look ahead for trailing currency or unit word (e.g. "45,000 INR", "2 weeks", "5 pages")
        if unit.is_none() {
            let mut ws = raw_end_idx;
            while ws < chars.len() && chars[ws].ch == ' ' {
                ws += 1;
            }
            if ws > raw_end_idx && ws < chars.len() && chars[ws].ch.is_ascii_alphabetic() {
                let mut w_end = ws;
                while w_end < chars.len()
                    && (chars[w_end].ch.is_ascii_alphabetic() || chars[w_end].ch == '.')
                {
                    w_end += 1;
                }
                let word_slice = text[chars[ws].byte_start..chars[w_end - 1].byte_end]
                    .trim_end_matches('.')
                    .to_lowercase();
                if let Some(trailing_cur) = currency_from_word(&word_slice) {
                    if currency.is_none() {
                        currency = Some(trailing_cur);
                    }
                    raw_end_idx = w_end;
                } else if let Some(u) = normalize_count_unit(&word_slice) {
                    unit = Some(u.to_string());
                    raw_end_idx = w_end;
                }
            }
        }

        if currency.is_some() || unit.is_some() || had_multiplier || val >= 100.0 {
            let raw = text[chars[raw_start_idx].byte_start..chars[raw_end_idx - 1].byte_end]
                .trim()
                .to_string();
            tokens.push(NumericToken {
                raw,
                value_norm: format_numeric_value(val),
                currency,
                unit,
            });
        }

        i = raw_end_idx;
    }

    tokens
}

fn find_ungrounded_numeric(
    original_text: &str,
    req_title: &str,
    req_summary: &str,
    req_quote: &str,
) -> Option<String> {
    let combined = format!("{req_title} {req_summary} {req_quote}");
    let req_tokens = extract_numeric_tokens(&combined);
    if req_tokens.is_empty() {
        return None;
    }
    let source_tokens = extract_numeric_tokens(original_text);

    for req_tok in req_tokens {
        let grounded = source_tokens.iter().any(|src_tok| {
            let val_match = req_tok.value_norm == src_tok.value_norm;
            let cur_match = req_tok.currency.is_none()
                || src_tok.currency.is_none()
                || req_tok.currency == src_tok.currency;
            let unit_match = req_tok.unit.is_none() || req_tok.unit == src_tok.unit;
            val_match && cur_match && unit_match
        });
        if !grounded {
            return Some(req_tok.raw);
        }
    }

    None
}

pub fn verify_extraction_internal(
    original_text: &str,
    draft_json: &str,
) -> Result<VerificationOutput, String> {
    let parsed: DraftInput =
        serde_json::from_str(draft_json).map_err(|e| format!("Invalid draft JSON: {e}"))?;

    let draft_requirements = match parsed {
        DraftInput::Wrapped { requirements } => requirements,
        DraftInput::List(requirements) => requirements,
    };

    let mut verified = Vec::with_capacity(draft_requirements.len());

    for item in draft_requirements {
        let original_status = item.status.clone();
        let trimmed_quote = item.quote.trim();

        match item.status {
            RequirementStatus::Missing => {
                let span = if trimmed_quote.is_empty() {
                    None
                } else {
                    find_verbatim_utf16_span(original_text, trimmed_quote)
                };
                let match_score = if span.is_some() {
                    1.0
                } else {
                    compute_token_overlap_score(original_text, trimmed_quote)
                };
                verified.push(VerifiedRequirement {
                    title: item.title,
                    category: item.category,
                    status: RequirementStatus::Missing,
                    original_status,
                    quote: item.quote,
                    note: item.note,
                    quote_verified: span.is_some(),
                    span,
                    match_score,
                    numeric_mismatch: false,
                    downgraded_by_guardrail: false,
                    guardrail_reason: None,
                });
            }
            RequirementStatus::Unclear => {
                if let Some(span) = find_verbatim_utf16_span(original_text, trimmed_quote) {
                    verified.push(VerifiedRequirement {
                        title: item.title,
                        category: item.category,
                        status: RequirementStatus::Unclear,
                        original_status,
                        quote: item.quote,
                        note: item.note,
                        quote_verified: true,
                        span: Some(span),
                        match_score: 1.0,
                        numeric_mismatch: false,
                        downgraded_by_guardrail: false,
                        guardrail_reason: None,
                    });
                } else {
                    let match_score = compute_token_overlap_score(original_text, trimmed_quote);
                    let pct = (match_score * 100.0).round() as usize;
                    let reason = if trimmed_quote.is_empty() {
                        Some("Unclear item had no verbatim source quote attached.".to_string())
                    } else {
                        Some(format!(
                            "Attached quote not found verbatim in source ({pct}% token overlap)."
                        ))
                    };
                    verified.push(VerifiedRequirement {
                        title: item.title,
                        category: item.category,
                        status: RequirementStatus::Unclear,
                        original_status,
                        quote: item.quote,
                        note: item.note,
                        quote_verified: false,
                        span: None,
                        match_score,
                        numeric_mismatch: false,
                        downgraded_by_guardrail: false,
                        guardrail_reason: reason,
                    });
                }
            }
            RequirementStatus::Confirmed => {
                let ungrounded_num = find_ungrounded_numeric(
                    original_text,
                    &item.title,
                    &item.summary,
                    &item.quote,
                );

                if let Some(span) = find_verbatim_utf16_span(original_text, trimmed_quote) {
                    if let Some(bad_fig) = ungrounded_num {
                        verified.push(VerifiedRequirement {
                            title: item.title,
                            category: item.category,
                            status: RequirementStatus::Unclear,
                            original_status,
                            quote: item.quote,
                            note: item.note,
                            quote_verified: true,
                            span: Some(span),
                            match_score: 1.0,
                            numeric_mismatch: true,
                            downgraded_by_guardrail: true,
                            guardrail_reason: Some(format!(
                                "Ungrounded figure ({bad_fig}) not present in client message"
                            )),
                        });
                    } else {
                        verified.push(VerifiedRequirement {
                            title: item.title,
                            category: item.category,
                            status: RequirementStatus::Confirmed,
                            original_status,
                            quote: item.quote,
                            note: item.note,
                            quote_verified: true,
                            span: Some(span),
                            match_score: 1.0,
                            numeric_mismatch: false,
                            downgraded_by_guardrail: false,
                            guardrail_reason: None,
                        });
                    }
                } else {
                    let match_score = compute_token_overlap_score(original_text, trimmed_quote);
                    let pct = (match_score * 100.0).round() as usize;
                    let numeric_mismatch = ungrounded_num.is_some();

                    let (new_status, reason) = if let Some(bad_fig) = ungrounded_num {
                        if match_score >= 0.55 {
                            (
                                RequirementStatus::Unclear,
                                format!(
                                    "Ungrounded figure ({bad_fig}) not present in client message — paraphrased wording ({pct}% token overlap)"
                                ),
                            )
                        } else {
                            (
                                RequirementStatus::Missing,
                                format!(
                                    "Ungrounded figure ({bad_fig}) not present in client message — phrase not found verbatim ({pct}% token overlap)"
                                ),
                            )
                        }
                    } else if match_score >= 0.55 {
                        (
                            RequirementStatus::Unclear,
                            format!(
                                "Paraphrased wording ({pct}% token overlap) — verify exact client phrasing"
                            ),
                        )
                    } else {
                        (
                            RequirementStatus::Missing,
                            format!(
                                "Unverified claim ({pct}% token overlap) — phrase not found verbatim in source"
                            ),
                        )
                    };

                    verified.push(VerifiedRequirement {
                        title: item.title,
                        category: item.category,
                        status: new_status,
                        original_status,
                        quote: item.quote,
                        note: item.note,
                        quote_verified: false,
                        span: None,
                        match_score,
                        numeric_mismatch,
                        downgraded_by_guardrail: true,
                        guardrail_reason: Some(reason),
                    });
                }
            }
        }
    }

    let summary = VerificationSummary {
        total_requirements: verified.len(),
        confirmed_count: verified
            .iter()
            .filter(|r| r.status == RequirementStatus::Confirmed)
            .count(),
        unclear_count: verified
            .iter()
            .filter(|r| r.status == RequirementStatus::Unclear)
            .count(),
        missing_count: verified
            .iter()
            .filter(|r| r.status == RequirementStatus::Missing)
            .count(),
        verified_quote_count: verified.iter().filter(|r| r.quote_verified).count(),
        downgraded_count: verified.iter().filter(|r| r.downgraded_by_guardrail).count(),
    };

    Ok(VerificationOutput {
        requirements: verified,
        summary,
    })
}

#[derive(Clone, Copy)]
struct CharInfo {
    ch: char,
    byte_start: usize,
    byte_end: usize,
    utf16_start: usize,
    utf16_end: usize,
}

fn collect_char_info(text: &str) -> Vec<CharInfo> {
    let mut out = Vec::with_capacity(text.chars().count());
    let mut utf16_pos = 0usize;
    for (byte_start, ch) in text.char_indices() {
        let byte_end = byte_start + ch.len_utf8();
        let utf16_start = utf16_pos;
        let utf16_end = utf16_pos + ch.len_utf16();
        utf16_pos = utf16_end;
        out.push(CharInfo {
            ch,
            byte_start,
            byte_end,
            utf16_start,
            utf16_end,
        });
    }
    out
}

fn is_word_char(ch: char) -> bool {
    ch.is_alphanumeric() || ch == '-' || ch == '_'
}

fn prev_word_lower(chars: &[CharInfo], before_idx: usize) -> Option<String> {
    let mut i = before_idx;
    while i > 0
        && !chars[i - 1].ch.is_alphanumeric()
        && chars[i - 1].ch != '\''
        && chars[i - 1].ch != '’'
    {
        if !chars[i - 1].ch.is_whitespace() {
            return None;
        }
        i -= 1;
    }
    if i == 0 {
        return None;
    }
    let end = i;
    while i > 0
        && (chars[i - 1].ch.is_alphanumeric()
            || chars[i - 1].ch == '\''
            || chars[i - 1].ch == '’')
    {
        i -= 1;
    }
    let word: String = chars[i..end]
        .iter()
        .map(|c| canonicalize_char(c.ch).to_lowercase().to_string())
        .collect();
    Some(word)
}

fn match_literal_at(chars: &[CharInfo], start: usize, pattern: &str) -> Option<usize> {
    let pat_chars: Vec<char> = pattern.chars().collect();
    if start + pat_chars.len() > chars.len() {
        return None;
    }
    for (offset, expected) in pat_chars.iter().enumerate() {
        let actual = canonicalize_char(chars[start + offset].ch)
            .to_lowercase()
            .next()?;
        if actual != *expected {
            return None;
        }
    }
    Some(start + pat_chars.len())
}

fn match_around_number(chars: &[CharInfo], start: usize) -> Option<usize> {
    let after_around = match_literal_at(chars, start, "around")?;
    if after_around >= chars.len() || is_word_char(chars[after_around].ch) {
        return None;
    }

    let mut ws = after_around;
    while ws < chars.len() && (chars[ws].ch == ' ' || chars[ws].ch == '\t') {
        ws += 1;
    }
    if ws == after_around || ws >= chars.len() {
        return None;
    }

    let mut num_start = ws;
    if matches!(chars[num_start].ch, '$' | '₹' | '€' | '£' | '~') {
        num_start += 1;
        while num_start < chars.len() && chars[num_start].ch == ' ' {
            num_start += 1;
        }
    }
    if num_start >= chars.len() || !chars[num_start].ch.is_ascii_digit() {
        return None;
    }

    let mut num_end = num_start;
    while num_end < chars.len()
        && (chars[num_end].ch.is_ascii_digit()
            || chars[num_end].ch == ','
            || chars[num_end].ch == '.')
    {
        num_end += 1;
    }
    while num_end > num_start && matches!(chars[num_end - 1].ch, '.' | ',') {
        num_end -= 1;
    }
    if num_end < chars.len() && matches!(chars[num_end].ch, 'k' | 'K' | 'm' | 'M') {
        let after_suffix = num_end + 1;
        if after_suffix == chars.len() || !is_word_char(chars[after_suffix].ch) {
            num_end = after_suffix;
        }
    }

    if num_end > num_start {
        Some(num_end)
    } else {
        None
    }
}

fn vague_prompt(category: &str, normalized: &str) -> &'static str {
    match normalized {
        "modern" => "Ask what 'modern' means visually (reference sites, typography, spacing, or palette).",
        "simple" => "Clarify which flows stay minimal and which core capabilities cannot be cut.",
        "quickly" => "Request a concrete target date or sprint milestone instead of 'quickly'.",
        "asap" => "Confirm the exact deadline date and whether a phased launch is acceptable.",
        "clean" => "Ask for 1–2 reference layouts illustrating what 'clean' means for visual density.",
        "nice" => "Ask what makes the experience feel 'nice' (visual polish, motion, or copy tone).",
        "fast" => "Define measurable speed targets (load latency, API response time, or delivery window).",
        "soon" => "Establish a specific calendar date or sprint target instead of 'soon'.",
        "user-friendly" => "Clarify target user skill level and concrete usability or accessibility checks.",
        "responsive" => "Confirm required breakpoints (mobile, tablet, desktop) and mobile-first priorities.",
        "affordable" => "Confirm an explicit budget ceiling to align v1 scope before quoting.",
        "budget-friendly" => "Ask for the exact budget range so non-essential features can be prioritized.",
        "cheap" => "Confirm the maximum budget and which tradeoffs (templates vs. custom) are acceptable.",
        "reasonable" => "Ask what numeric range or rate feels 'reasonable' for timeline or budget.",
        "professional" => "Ask what signals 'professional' in their domain (brand guide, compliance, tone).",
        "etc." => "Ask the client to list every remaining item explicitly so hidden scope is not missed.",
        "like X" => "Ask which specific workflows or styles from the reference should be copied vs. excluded.",
        "similar to" => "Clarify which exact features from that reference are in scope for v1.",
        "something like" => "Request concrete requirements instead of a broad 'something like' analogy.",
        "maybe" => "Confirm whether this item is a firm v1 requirement or an optional Phase 2 idea.",
        "probably" => "Ask the client to confirm yes/no so engineering estimates aren't built on guesses.",
        "hopefully" => "Clarify whether this is a hard requirement or a stretch goal.",
        "flexible" => "Confirm the hard constraints (latest launch date, max budget) behind 'flexible'.",
        "eventually" => "Separate immediate v1 deliverables from future Phase 2 backlog items.",
        "tbd" => "Assign an owner and deadline to resolve this TBD decision before kickoff.",
        "minimal" => "Define the exact minimum feature set required for initial sign-off.",
        "premium" => "Clarify which bespoke design, animation, or SLA expectations 'premium' implies.",
        "intuitive" => "Specify the key user flows and onboarding expectations to test usability.",
        "seamless" => "Identify which integrations or handoffs must run automatically with zero manual steps.",
        "scalable" => "Confirm concrete traffic, concurrency, or data-volume targets for v1.",
        "standard" => "Specify which industry standard or default convention is expected (auth, export, SLA).",
        "basic" => "List the exact baseline fields, roles, or actions included in 'basic'.",
        "around N" => "Replace the approximate number with a firm range, cap, or target figure.",
        _ => match category {
            "timeline" => "Establish a firm calendar date or milestone window.",
            "budget" => "Confirm a numeric budget range or cap before scoping.",
            "design" => "Request 1–2 visual references and concrete layout criteria.",
            "reference" => "Specify which features from the reference are in scope vs. excluded.",
            _ => "Define concrete, testable acceptance criteria for this phrase.",
        },
    }
}

pub fn scan_vague_terms_internal(original_text: &str) -> VagueScanOutput {
    let chars = collect_char_info(original_text);
    let mut matches: Vec<VagueTermMatch> = Vec::new();
    let mut occupied_until_char_idx = 0usize;

    let patterns: &[(&str, &str, &str)] = &[
        ("budget-friendly", "budget-friendly", "budget"),
        ("budget friendly", "budget-friendly", "budget"),
        ("user-friendly", "user-friendly", "design"),
        ("user friendly", "user-friendly", "design"),
        ("something like", "something like", "reference"),
        ("similar to", "similar to", "reference"),
        ("professional", "professional", "design"),
        ("reasonable", "reasonable", "budget"),
        ("affordable", "affordable", "budget"),
        ("responsive", "responsive", "scope"),
        ("eventually", "eventually", "timeline"),
        ("hopefully", "hopefully", "scope"),
        ("intuitive", "intuitive", "design"),
        ("probably", "probably", "scope"),
        ("flexible", "flexible", "timeline"),
        ("seamless", "seamless", "scope"),
        ("scalable", "scalable", "scope"),
        ("standard", "standard", "scope"),
        ("quickly", "quickly", "timeline"),
        ("minimal", "minimal", "design"),
        ("premium", "premium", "design"),
        ("modern", "modern", "design"),
        ("simple", "simple", "scope"),
        ("clean", "clean", "design"),
        ("cheap", "cheap", "budget"),
        ("maybe", "maybe", "scope"),
        ("basic", "basic", "scope"),
        ("asap", "asap", "timeline"),
        ("nice", "nice", "design"),
        ("fast", "fast", "scope"),
        ("soon", "soon", "timeline"),
        ("etc.", "etc.", "scope"),
        ("etc", "etc.", "scope"),
        ("tbd", "tbd", "timeline"),
    ];

    let mut i = 0usize;
    while i < chars.len() {
        if i < occupied_until_char_idx {
            i += 1;
            continue;
        }

        let start_boundary = i == 0 || !is_word_char(chars[i - 1].ch);
        if !start_boundary {
            i += 1;
            continue;
        }

        if let Some(end_idx) = match_around_number(&chars, i) {
            let byte_start = chars[i].byte_start;
            let byte_end = chars[end_idx - 1].byte_end;
            let utf16_start = chars[i].utf16_start;
            let utf16_end = chars[end_idx - 1].utf16_end;

            matches.push(VagueTermMatch {
                term: original_text[byte_start..byte_end].to_string(),
                normalized_term: "around N".to_string(),
                category: "budget".to_string(),
                span: [utf16_start, utf16_end],
                prompt: vague_prompt("budget", "around N").to_string(),
            });
            occupied_until_char_idx = end_idx;
            i = end_idx;
            continue;
        }

        let mut matched_here = false;

        for (pat, canonical, category) in patterns {
            if let Some(end_idx) = match_literal_at(&chars, i, pat) {
                let end_boundary = if *pat == "etc." {
                    end_idx == chars.len() || !chars[end_idx].ch.is_alphanumeric()
                } else {
                    end_idx == chars.len() || !is_word_char(chars[end_idx].ch)
                };

                if end_boundary {
                    let byte_start = chars[i].byte_start;
                    let byte_end = chars[end_idx - 1].byte_end;
                    let utf16_start = chars[i].utf16_start;
                    let utf16_end = chars[end_idx - 1].utf16_end;

                    matches.push(VagueTermMatch {
                        term: original_text[byte_start..byte_end].to_string(),
                        normalized_term: (*canonical).to_string(),
                        category: (*category).to_string(),
                        span: [utf16_start, utf16_end],
                        prompt: vague_prompt(category, canonical).to_string(),
                    });
                    occupied_until_char_idx = end_idx;
                    i = end_idx;
                    matched_here = true;
                    break;
                }
            }
        }

        if matched_here {
            continue;
        }

        if let Some(after_like) = match_literal_at(&chars, i, "like") {
            let end_boundary = after_like == chars.len() || !is_word_char(chars[after_like].ch);
            if end_boundary {
                let mut ws = after_like;
                while ws < chars.len() && (chars[ws].ch == ' ' || chars[ws].ch == '\t') {
                    ws += 1;
                }
                if ws > after_like && ws < chars.len() && chars[ws].ch.is_alphanumeric() {
                    let mut target_end = ws;
                    while target_end < chars.len()
                        && (chars[target_end].ch.is_alphanumeric()
                            || chars[target_end].ch == '-'
                            || chars[target_end].ch == '.')
                    {
                        target_end += 1;
                    }
                    while target_end > ws && chars[target_end - 1].ch == '.' {
                        target_end -= 1;
                    }

                    if target_end > ws {
                        let target_slice =
                            &original_text[chars[ws].byte_start..chars[target_end - 1].byte_end];
                        let target_lower = target_slice.to_lowercase();
                        let prev_word = prev_word_lower(&chars, i);

                        let modal_prev = matches!(
                            prev_word.as_deref(),
                            Some(
                                "would"
                                    | "i'd"
                                    | "we'd"
                                    | "they'd"
                                    | "you'd"
                                    | "'d"
                                    | "will"
                                    | "may"
                                    | "might"
                                    | "could"
                                    | "to"
                                    | "don't"
                                    | "do"
                            )
                        );
                        let comparison_prev = matches!(
                            prev_word.as_deref(),
                            Some(
                                "look"
                                    | "looks"
                                    | "looking"
                                    | "feel"
                                    | "feels"
                                    | "feeling"
                                    | "something"
                                    | "anything"
                                    | "similar"
                                    | "just"
                                    | "site"
                                    | "sites"
                                    | "website"
                                    | "app"
                                    | "apps"
                                    | "page"
                                    | "pages"
                                    | "design"
                                    | "style"
                                    | "interface"
                                    | "ui"
                                    | "platform"
                                    | "tool"
                                    | "tools"
                                    | "dashboard"
                                    | "portal"
                            )
                        );
                        let starts_upper = chars[ws].ch.is_ascii_uppercase();
                        let non_infinitive = !matches!(
                            target_lower.as_str(),
                            "to" | "a" | "an" | "the" | "it" | "if" | "how" | "what" | "when" | "you" | "we" | "i"
                        );

                        if (!modal_prev && (starts_upper || comparison_prev || non_infinitive))
                            || (comparison_prev && !matches!(target_lower.as_str(), "to"))
                        {
                            let mut final_end = target_end;
                            let mut ws2 = target_end;
                            while ws2 < chars.len() && (chars[ws2].ch == ' ' || chars[ws2].ch == '\t') {
                                ws2 += 1;
                            }
                            if ws2 > target_end
                                && ws2 + 1 < chars.len()
                                && chars[ws2].ch.is_ascii_uppercase()
                                && chars[ws2 + 1].ch.is_ascii_lowercase()
                            {
                                let mut second_end = ws2;
                                while second_end < chars.len()
                                    && (chars[second_end].ch.is_alphanumeric()
                                        || chars[second_end].ch == '-')
                                {
                                    second_end += 1;
                                }
                                let second_slice = original_text
                                    [chars[ws2].byte_start..chars[second_end - 1].byte_end]
                                    .to_lowercase();
                                if second_end > ws2
                                    && !matches!(
                                        second_slice.as_str(),
                                        "asap" | "soon" | "quickly" | "fast" | "maybe" | "tbd"
                                    )
                                {
                                    final_end = second_end;
                                }
                            }

                            let byte_start = chars[i].byte_start;
                            let byte_end = chars[final_end - 1].byte_end;
                            let utf16_start = chars[i].utf16_start;
                            let utf16_end = chars[final_end - 1].utf16_end;

                            matches.push(VagueTermMatch {
                                term: original_text[byte_start..byte_end].to_string(),
                                normalized_term: "like X".to_string(),
                                category: "reference".to_string(),
                                span: [utf16_start, utf16_end],
                                prompt: vague_prompt("reference", "like X").to_string(),
                            });
                            occupied_until_char_idx = final_end;
                            i = final_end;
                            continue;
                        }
                    }
                }
            }
        }

        i += 1;
    }

    let count = matches.len();
    VagueScanOutput {
        terms: matches,
        count,
    }
}

fn is_tbc_value(val: &str) -> bool {
    let normalized = val.trim().to_lowercase();
    normalized.is_empty()
        || normalized == "to be confirmed"
        || normalized == "tbd"
        || normalized == "tbc"
}

pub fn compute_readiness_internal(
    verified_json: &str,
    brief_json: &str,
) -> Result<ReadinessOutput, String> {
    let parsed_reqs: VerifiedInput = serde_json::from_str(verified_json)
        .map_err(|e| format!("Invalid verified requirements JSON: {e}"))?;
    let brief: BriefInput =
        serde_json::from_str(brief_json).map_err(|e| format!("Invalid brief JSON: {e}"))?;

    let reqs = match parsed_reqs {
        VerifiedInput::Wrapped { requirements } => requirements,
        VerifiedInput::List(requirements) => requirements,
    };

    let confirmed = reqs
        .iter()
        .filter(|r| r.status == RequirementStatus::Confirmed)
        .count();
    let unclear = reqs
        .iter()
        .filter(|r| r.status == RequirementStatus::Unclear)
        .count();
    let missing = reqs
        .iter()
        .filter(|r| r.status == RequirementStatus::Missing)
        .count();
    let downgraded = reqs.iter().filter(|r| r.downgraded_by_guardrail).count();

    let deliverables_resolved = brief
        .deliverables
        .iter()
        .any(|d| !is_tbc_value(d.as_text()));

    let single_fields = [
        &brief.goal,
        &brief.target_users,
        &brief.scope,
        &brief.timeline,
        &brief.content_ownership,
        &brief.acceptance_criteria,
    ];

    let mut tbc_fields = single_fields.iter().filter(|f| is_tbc_value(f)).count();
    if !deliverables_resolved {
        tbc_fields += 1;
    }

    let total_fields = 7usize;
    let resolved_fields = total_fields.saturating_sub(tbc_fields);
    let brief_ratio = resolved_fields as f64 / total_fields as f64;

    let total_reqs = reqs.len();
    let raw_score = if total_reqs == 0 {
        brief_ratio * 100.0
    } else {
        let req_points = (confirmed as f64 * 1.0 + unclear as f64 * 0.35) / total_reqs as f64;
        let penalty = downgraded as f64 * 4.0;
        (brief_ratio * 60.0 + req_points * 40.0 - penalty).clamp(0.0, 100.0)
    };

    let score = raw_score.round().clamp(0.0, 100.0) as u8;
    let blocking_unknowns = missing + unclear + tbc_fields;

    Ok(ReadinessOutput {
        score,
        confirmed,
        unclear,
        missing,
        downgraded,
        tbc_fields,
        blocking_unknowns,
    })
}

#[wasm_bindgen]
pub fn verify_extraction(original_text: &str, draft_json: &str) -> String {
    match verify_extraction_internal(original_text, draft_json) {
        Ok(out) => serde_json::to_string(&out)
            .unwrap_or_else(|e| format!("{{\"error\":\"Serialization failed: {}\"}}", e)),
        Err(err) => serde_json::json!({ "error": err }).to_string(),
    }
}

#[wasm_bindgen]
pub fn scan_vague_terms(original_text: &str) -> String {
    let out = scan_vague_terms_internal(original_text);
    serde_json::to_string(&out)
        .unwrap_or_else(|e| format!("{{\"error\":\"Serialization failed: {}\"}}", e))
}

#[wasm_bindgen]
pub fn compute_readiness(verified_json: &str, brief_json: &str) -> String {
    match compute_readiness_internal(verified_json, brief_json) {
        Ok(out) => serde_json::to_string(&out)
            .unwrap_or_else(|e| format!("{{\"error\":\"Serialization failed: {}\"}}", e)),
        Err(err) => serde_json::json!({ "error": err }).to_string(),
    }
}

#[derive(Clone)]
struct SpanHit {
    quote: String,
    span: [usize; 2],
}

fn spans_overlap(a: [usize; 2], b: [usize; 2]) -> bool {
    !(a[1] <= b[0] || b[1] <= a[0])
}

fn find_phrase_hits(original_text: &str, chars: &[CharInfo], phrases: &[&str]) -> Vec<SpanHit> {
    let mut hits = Vec::new();
    let mut i = 0usize;

    while i < chars.len() {
        let start_boundary = i == 0 || !is_word_char(chars[i - 1].ch);
        if !start_boundary {
            i += 1;
            continue;
        }

        let mut matched_end: Option<usize> = None;
        for pat in phrases {
            if let Some(end_idx) = match_literal_at(chars, i, pat) {
                let end_boundary =
                    end_idx == chars.len() || !is_word_char(chars[end_idx].ch);
                if end_boundary {
                    matched_end = Some(end_idx);
                    break;
                }
            }
        }

        if let Some(end_idx) = matched_end {
            let byte_start = chars[i].byte_start;
            let byte_end = chars[end_idx - 1].byte_end;
            hits.push(SpanHit {
                quote: original_text[byte_start..byte_end].to_string(),
                span: [chars[i].utf16_start, chars[end_idx - 1].utf16_end],
            });
            i = end_idx;
        } else {
            i += 1;
        }
    }

    hits
}

fn find_under_budget_hits(original_text: &str, chars: &[CharInfo]) -> Vec<SpanHit> {
    let mut hits = Vec::new();
    let mut i = 0usize;

    while i < chars.len() {
        let start_boundary = i == 0 || !is_word_char(chars[i - 1].ch);
        if !start_boundary {
            i += 1;
            continue;
        }

        if let Some(after_under) = match_literal_at(chars, i, "under") {
            if after_under < chars.len() && !is_word_char(chars[after_under].ch) {
                let mut ws = after_under;
                while ws < chars.len() && (chars[ws].ch == ' ' || chars[ws].ch == '\t') {
                    ws += 1;
                }
                if ws > after_under && ws < chars.len() {
                    let mut num_start = ws;
                    if matches!(chars[num_start].ch, '$' | '₹' | '€' | '£') {
                        num_start += 1;
                        while num_start < chars.len() && chars[num_start].ch == ' ' {
                            num_start += 1;
                        }
                    }
                    if num_start < chars.len() && chars[num_start].ch.is_ascii_digit() {
                        let mut num_end = num_start;
                        let mut digits = String::new();
                        while num_end < chars.len()
                            && (chars[num_end].ch.is_ascii_digit() || chars[num_end].ch == ',')
                        {
                            if chars[num_end].ch.is_ascii_digit() {
                                digits.push(chars[num_end].ch);
                            }
                            num_end += 1;
                        }
                        let mut multiplier = 1usize;
                        if num_end < chars.len() && matches!(chars[num_end].ch, 'k' | 'K') {
                            let after_k = num_end + 1;
                            if after_k == chars.len() || !is_word_char(chars[after_k].ch) {
                                multiplier = 1000;
                                num_end = after_k;
                            }
                        }
                        if let Ok(base) = digits.parse::<usize>() {
                            let value = base.saturating_mul(multiplier);
                            if value <= 20_000 {
                                let byte_start = chars[i].byte_start;
                                let byte_end = chars[num_end - 1].byte_end;
                                hits.push(SpanHit {
                                    quote: original_text[byte_start..byte_end].to_string(),
                                    span: [chars[i].utf16_start, chars[num_end - 1].utf16_end],
                                });
                                i = num_end;
                                continue;
                            }
                        }
                    }
                }
            }
        }
        i += 1;
    }

    hits
}

fn pick_first_conflict(
    group_a: &[SpanHit],
    group_b: &[SpanHit],
    exclude_overlap_with_b: bool,
) -> Option<(SpanHit, SpanHit)> {
    for a in group_a {
        if exclude_overlap_with_b && group_b.iter().any(|b| spans_overlap(a.span, b.span)) {
            continue;
        }
        for b in group_b {
            if !spans_overlap(a.span, b.span) {
                return Some((a.clone(), b.clone()));
            }
        }
    }
    None
}

pub fn scan_contradictions_internal(original_text: &str) -> ContradictionScanOutput {
    let chars = collect_char_info(original_text);
    let mut contradictions = Vec::new();

    // 1. Timeline conflict
    let timeline_urgent = find_phrase_hits(
        original_text,
        &chars,
        &[
            "end of week",
            "immediately",
            "next friday",
            "this week",
            "tomorrow",
            "urgent",
            "asap",
            "rush",
        ],
    );
    let timeline_relaxed = find_phrase_hits(
        original_text,
        &chars,
        &[
            "flexible on launch date",
            "no strict deadline",
            "flexible on launch",
            "flexible timeline",
            "not urgent",
            "eventually",
            "whenever",
            "no rush",
        ],
    );
    if let Some((a, b)) = pick_first_conflict(&timeline_urgent, &timeline_relaxed, true) {
        contradictions.push(ContradictionMatch {
            category: "timeline".to_string(),
            quote_a: a.quote.clone(),
            span_a: a.span,
            quote_b: b.quote.clone(),
            span_b: b.span,
            explanation: format!(
                "Urgent deadline phrasing (\"{}\") conflicts with open-ended timing (\"{}\").",
                a.quote, b.quote
            ),
            suggested_question: format!(
                "You mentioned \"{}\" as well as \"{}\" — which launch date should we commit to for v1?",
                a.quote, b.quote
            ),
        });
    }

    // 2. Budget vs. scope/quality conflict
    let mut budget_low = find_phrase_hits(
        original_text,
        &chars,
        &[
            "budget-friendly",
            "budget friendly",
            "minimal budget",
            "tight budget",
            "low budget",
            "bootstrap",
            "cheap",
            "free",
        ],
    );
    budget_low.extend(find_under_budget_hits(original_text, &chars));
    budget_low.sort_by_key(|h| h.span[0]);

    let budget_expansive = find_phrase_hits(
        original_text,
        &chars,
        &[
            "end-to-end platform",
            "real-time dashboard",
            "realtime dashboard",
            "full-stack",
            "full stack",
            "enterprise",
            "everything",
            "mobile app",
            "custom ai",
            "premium",
        ],
    );
    if let Some((a, b)) = pick_first_conflict(&budget_low, &budget_expansive, true) {
        contradictions.push(ContradictionMatch {
            category: "budget".to_string(),
            quote_a: a.quote.clone(),
            span_a: a.span,
            quote_b: b.quote.clone(),
            span_b: b.span,
            explanation: format!(
                "Tight budget constraint (\"{}\") may not cover expansive scope (\"{}\").",
                a.quote, b.quote
            ),
            suggested_question: format!(
                "Given your \"{}\" budget constraint, should \"{}\" be scoped down or phased into v2?",
                a.quote, b.quote
            ),
        });
    }

    // 3. Scope contradiction
    let scope_minimal_raw = find_phrase_hits(
        original_text,
        &chars,
        &[
            "only a landing page",
            "just a simple",
            "one-page",
            "one page",
            "minimal",
        ],
    );
    // Avoid colliding with "minimal budget" from category 2
    let scope_minimal: Vec<SpanHit> = scope_minimal_raw
        .into_iter()
        .filter(|h| !budget_low.iter().any(|b| spans_overlap(h.span, b.span)))
        .collect();

    let scope_complex = find_phrase_hits(
        original_text,
        &chars,
        &[
            "payment gateway",
            "admin dashboard",
            "booking system",
            "user accounts",
            "multi-vendor",
            "multi vendor",
            "e-commerce",
            "ecommerce",
            "inventory",
        ],
    );
    if let Some((a, b)) = pick_first_conflict(&scope_minimal, &scope_complex, true) {
        contradictions.push(ContradictionMatch {
            category: "scope".to_string(),
            quote_a: a.quote.clone(),
            span_a: a.span,
            quote_b: b.quote.clone(),
            span_b: b.span,
            explanation: format!(
                "Minimal scope framing (\"{}\") conflicts with multi-system requirement (\"{}\").",
                a.quote, b.quote
            ),
            suggested_question: format!(
                "You asked for \"{}\" alongside \"{}\" — should v1 stay a single landing page or include the full {} workflow?",
                a.quote,
                b.quote,
                b.quote.to_lowercase()
            ),
        });
    }

    let count = contradictions.len();
    ContradictionScanOutput {
        contradictions,
        count,
    }
}

#[wasm_bindgen]
pub fn scan_contradictions(original_text: &str) -> String {
    let out = scan_contradictions_internal(original_text);
    serde_json::to_string(&out)
        .unwrap_or_else(|e| format!("{{\"error\":\"Serialization failed: {}\"}}", e))
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct PreflightScanOutput {
    pub vague_count: usize,
    pub contradiction_count: usize,
    pub char_count: usize,
    pub word_count: usize,
    pub sample_vague: Vec<String>,
    pub conflict_categories: Vec<String>,
}

pub fn preflight_scan_internal(original_text: &str) -> PreflightScanOutput {
    let vague = scan_vague_terms_internal(original_text);
    let contradictions = scan_contradictions_internal(original_text);

    let mut seen_vague = HashSet::new();
    let mut sample_vague = Vec::new();
    for item in &vague.terms {
        let lower = item.term.to_lowercase();
        if seen_vague.insert(lower) {
            sample_vague.push(item.term.clone());
            if sample_vague.len() == 3 {
                break;
            }
        }
    }

    let mut seen_cats = HashSet::new();
    let mut conflict_categories = Vec::new();
    for item in &contradictions.contradictions {
        if seen_cats.insert(item.category.clone()) {
            conflict_categories.push(item.category.clone());
        }
    }

    PreflightScanOutput {
        vague_count: vague.count,
        contradiction_count: contradictions.count,
        char_count: original_text.chars().count(),
        word_count: original_text.split_whitespace().count(),
        sample_vague,
        conflict_categories,
    }
}

#[wasm_bindgen]
pub fn preflight_scan(original_text: &str) -> String {
    let out = preflight_scan_internal(original_text);
    serde_json::to_string(&out)
        .unwrap_or_else(|e| format!("{{\"error\":\"Serialization failed: {}\"}}", e))
}

#[derive(Debug, Clone, Deserialize)]
#[serde(untagged)]
enum DiffVerifiedInput {
    Wrapped {
        requirements: Vec<DiffRequirementInput>,
    },
    List(Vec<DiffRequirementInput>),
}

#[derive(Debug, Clone, Deserialize)]
struct DiffRequirementInput {
    pub title: String,
    #[serde(default)]
    pub category: String,
    pub status: RequirementStatus,
    #[serde(default)]
    pub quote: String,
    #[serde(default)]
    pub quote_verified: bool,
    #[serde(default)]
    pub span: Option<[usize; 2]>,
    #[serde(default)]
    pub downgraded_by_guardrail: bool,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(untagged)]
enum DiffConflictsInput {
    Wrapped {
        contradictions: Vec<ContradictionMatch>,
    },
    List(Vec<ContradictionMatch>),
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct UpgradedItem {
    pub title: String,
    pub from_status: RequirementStatus,
    pub to_status: RequirementStatus,
    pub kind: String,
    pub match_score: f64,
    pub quote: String,
    pub span: Option<[usize; 2]>,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct ScopeAdditionItem {
    pub title: String,
    pub category: String,
    pub status: RequirementStatus,
    pub quote: String,
    pub span: Option<[usize; 2]>,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct RemovedRequirementItem {
    pub title: String,
    pub category: String,
    pub status: RequirementStatus,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct RevisionDiffOutput {
    pub readiness_before: u8,
    pub readiness_after: u8,
    pub readiness_delta: i32,
    pub confirmed_before: usize,
    pub confirmed_after: usize,
    pub downgraded_after: usize,
    pub tbc_before: usize,
    pub tbc_after: usize,
    pub tbc_delta: i32,
    pub newly_confirmed: Vec<UpgradedItem>,
    pub upgraded_items: Vec<UpgradedItem>,
    pub scope_additions: Vec<ScopeAdditionItem>,
    pub removed_or_deferred: Vec<RemovedRequirementItem>,
    pub resolved_conflicts: Vec<ContradictionMatch>,
    pub new_conflicts: Vec<ContradictionMatch>,
}

fn normalize_title_key(title: &str) -> String {
    title
        .chars()
        .map(canonicalize_char)
        .collect::<String>()
        .to_lowercase()
        .split(|c: char| !c.is_alphanumeric())
        .filter(|s| !s.is_empty())
        .collect::<Vec<_>>()
        .join(" ")
}

fn title_similarity(a: &DiffRequirementInput, b: &DiffRequirementInput) -> f64 {
    let key_a = normalize_title_key(&a.title);
    let key_b = normalize_title_key(&b.title);
    if !key_a.is_empty() && key_a == key_b {
        return 1.0;
    }

    let toks_a = extract_meaningful_tokens(&a.title);
    let toks_b = extract_meaningful_tokens(&b.title);
    if toks_a.is_empty() || toks_b.is_empty() {
        return 0.0;
    }

    let matched = toks_a
        .iter()
        .filter(|ta| toks_b.iter().any(|tb| tokens_match(ta, tb)))
        .count();

    if matched == 0 {
        return 0.0;
    }

    let dice = (2.0 * matched as f64) / (toks_a.len() + toks_b.len()) as f64;
    let same_category = !a.category.trim().is_empty()
        && a.category.trim().eq_ignore_ascii_case(b.category.trim());
    let boosted = if same_category { dice + 0.1 } else { dice };
    (boosted.min(1.0) * 100.0).round() / 100.0
}

fn conflicts_match(a: &ContradictionMatch, b: &ContradictionMatch) -> bool {
    if !a.category.eq_ignore_ascii_case(&b.category) {
        return false;
    }
    let qa = normalize_title_key(&a.quote_a);
    let qb = normalize_title_key(&a.quote_b);
    let qa2 = normalize_title_key(&b.quote_a);
    let qb2 = normalize_title_key(&b.quote_b);
    qa == qa2 || qb == qb2 || (qa == qb2 && qb == qa2)
}

pub fn diff_revisions_internal(
    prev_verified_json: &str,
    next_verified_json: &str,
    prev_readiness_json: &str,
    next_readiness_json: &str,
    prev_conflicts_json: &str,
    next_conflicts_json: &str,
) -> Result<RevisionDiffOutput, String> {
    let prev_parsed: DiffVerifiedInput = serde_json::from_str(prev_verified_json)
        .map_err(|e| format!("Invalid prev_verified_json: {e}"))?;
    let next_parsed: DiffVerifiedInput = serde_json::from_str(next_verified_json)
        .map_err(|e| format!("Invalid next_verified_json: {e}"))?;
    let prev_readiness: ReadinessOutput = serde_json::from_str(prev_readiness_json)
        .map_err(|e| format!("Invalid prev_readiness_json: {e}"))?;
    let next_readiness: ReadinessOutput = serde_json::from_str(next_readiness_json)
        .map_err(|e| format!("Invalid next_readiness_json: {e}"))?;
    let prev_conflicts_parsed: DiffConflictsInput = serde_json::from_str(prev_conflicts_json)
        .map_err(|e| format!("Invalid prev_conflicts_json: {e}"))?;
    let next_conflicts_parsed: DiffConflictsInput = serde_json::from_str(next_conflicts_json)
        .map_err(|e| format!("Invalid next_conflicts_json: {e}"))?;

    let prev_reqs = match prev_parsed {
        DiffVerifiedInput::Wrapped { requirements } => requirements,
        DiffVerifiedInput::List(requirements) => requirements,
    };
    let next_reqs = match next_parsed {
        DiffVerifiedInput::Wrapped { requirements } => requirements,
        DiffVerifiedInput::List(requirements) => requirements,
    };
    let prev_conflicts = match prev_conflicts_parsed {
        DiffConflictsInput::Wrapped { contradictions } => contradictions,
        DiffConflictsInput::List(contradictions) => contradictions,
    };
    let next_conflicts = match next_conflicts_parsed {
        DiffConflictsInput::Wrapped { contradictions } => contradictions,
        DiffConflictsInput::List(contradictions) => contradictions,
    };

    // 1-to-1 greedy matching across revisions
    let mut candidates: Vec<(usize, usize, f64)> = Vec::new();
    for (pi, p) in prev_reqs.iter().enumerate() {
        for (ni, n) in next_reqs.iter().enumerate() {
            let score = title_similarity(p, n);
            if score >= 0.55 {
                candidates.push((pi, ni, score));
            }
        }
    }
    candidates.sort_by(|a, b| b.2.partial_cmp(&a.2).unwrap_or(std::cmp::Ordering::Equal));

    let mut matched_prev = vec![false; prev_reqs.len()];
    let mut matched_next = vec![false; next_reqs.len()];
    let mut pairs: Vec<(usize, usize, f64)> = Vec::new();

    for (pi, ni, score) in candidates {
        if !matched_prev[pi] && !matched_next[ni] {
            matched_prev[pi] = true;
            matched_next[ni] = true;
            pairs.push((pi, ni, score));
        }
    }

    let mut newly_confirmed = Vec::new();
    let mut upgraded_items = Vec::new();

    for (pi, ni, score) in pairs {
        let prev = &prev_reqs[pi];
        let next = &next_reqs[ni];

        match (&prev.status, &next.status) {
            (RequirementStatus::Unclear | RequirementStatus::Missing, RequirementStatus::Confirmed) => {
                let item = UpgradedItem {
                    title: next.title.clone(),
                    from_status: prev.status.clone(),
                    to_status: RequirementStatus::Confirmed,
                    kind: "newly_confirmed".to_string(),
                    match_score: score,
                    quote: next.quote.clone(),
                    span: next.span,
                };
                newly_confirmed.push(item.clone());
                upgraded_items.push(item);
            }
            (RequirementStatus::Missing, RequirementStatus::Unclear) => {
                upgraded_items.push(UpgradedItem {
                    title: next.title.clone(),
                    from_status: RequirementStatus::Missing,
                    to_status: RequirementStatus::Unclear,
                    kind: "clarified".to_string(),
                    match_score: score,
                    quote: next.quote.clone(),
                    span: next.span,
                });
            }
            (RequirementStatus::Confirmed, RequirementStatus::Unclear | RequirementStatus::Missing) => {
                upgraded_items.push(UpgradedItem {
                    title: next.title.clone(),
                    from_status: RequirementStatus::Confirmed,
                    to_status: next.status.clone(),
                    kind: "regressed".to_string(),
                    match_score: score,
                    quote: next.quote.clone(),
                    span: next.span,
                });
            }
            _ => {}
        }
    }

    let mut scope_additions = Vec::new();
    for (ni, next) in next_reqs.iter().enumerate() {
        if !matched_next[ni] {
            scope_additions.push(ScopeAdditionItem {
                title: next.title.clone(),
                category: next.category.clone(),
                status: next.status.clone(),
                quote: next.quote.clone(),
                span: next.span,
            });
            if next.status == RequirementStatus::Confirmed && next.quote_verified {
                let item = UpgradedItem {
                    title: next.title.clone(),
                    from_status: RequirementStatus::Missing,
                    to_status: RequirementStatus::Confirmed,
                    kind: "newly_confirmed".to_string(),
                    match_score: 1.0,
                    quote: next.quote.clone(),
                    span: next.span,
                };
                newly_confirmed.push(item.clone());
                upgraded_items.push(item);
            }
        }
    }

    let mut removed_or_deferred = Vec::new();
    for (pi, prev) in prev_reqs.iter().enumerate() {
        if !matched_prev[pi] {
            removed_or_deferred.push(RemovedRequirementItem {
                title: prev.title.clone(),
                category: prev.category.clone(),
                status: prev.status.clone(),
            });
        }
    }

    let resolved_conflicts: Vec<ContradictionMatch> = prev_conflicts
        .iter()
        .filter(|pc| !next_conflicts.iter().any(|nc| conflicts_match(pc, nc)))
        .cloned()
        .collect();

    let new_conflicts: Vec<ContradictionMatch> = next_conflicts
        .iter()
        .filter(|nc| !prev_conflicts.iter().any(|pc| conflicts_match(pc, nc)))
        .cloned()
        .collect();

    let confirmed_before = prev_reqs
        .iter()
        .filter(|r| r.status == RequirementStatus::Confirmed)
        .count();
    let confirmed_after = next_reqs
        .iter()
        .filter(|r| r.status == RequirementStatus::Confirmed)
        .count();
    let downgraded_after = next_reqs.iter().filter(|r| r.downgraded_by_guardrail).count();

    Ok(RevisionDiffOutput {
        readiness_before: prev_readiness.score,
        readiness_after: next_readiness.score,
        readiness_delta: next_readiness.score as i32 - prev_readiness.score as i32,
        confirmed_before,
        confirmed_after,
        downgraded_after,
        tbc_before: prev_readiness.tbc_fields,
        tbc_after: next_readiness.tbc_fields,
        tbc_delta: next_readiness.tbc_fields as i32 - prev_readiness.tbc_fields as i32,
        newly_confirmed,
        upgraded_items,
        scope_additions,
        removed_or_deferred,
        resolved_conflicts,
        new_conflicts,
    })
}

#[wasm_bindgen]
pub fn diff_revisions(
    prev_verified_json: &str,
    next_verified_json: &str,
    prev_readiness_json: &str,
    next_readiness_json: &str,
    prev_conflicts_json: &str,
    next_conflicts_json: &str,
) -> String {
    match diff_revisions_internal(
        prev_verified_json,
        next_verified_json,
        prev_readiness_json,
        next_readiness_json,
        prev_conflicts_json,
        next_conflicts_json,
    ) {
        Ok(out) => serde_json::to_string(&out)
            .unwrap_or_else(|e| format!("{{\"error\":\"Serialization failed: {}\"}}", e)),
        Err(err) => serde_json::json!({ "error": err }).to_string(),
    }
}

const SHA256_K: [u32; 64] = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

fn sha256_bytes(input: &[u8]) -> [u8; 32] {
    let mut h: [u32; 8] = [
        0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab,
        0x5be0cd19,
    ];

    let bit_len = (input.len() as u64).wrapping_mul(8);
    let mut padded = Vec::with_capacity(input.len() + 72);
    padded.extend_from_slice(input);
    padded.push(0x80);
    while (padded.len() % 64) != 56 {
        padded.push(0x00);
    }
    padded.extend_from_slice(&bit_len.to_be_bytes());

    for chunk in padded.chunks_exact(64) {
        let mut w = [0u32; 64];
        for i in 0..16 {
            let base = i * 4;
            w[i] = u32::from_be_bytes([
                chunk[base],
                chunk[base + 1],
                chunk[base + 2],
                chunk[base + 3],
            ]);
        }
        for i in 16..64 {
            let s0 = w[i - 15].rotate_right(7) ^ w[i - 15].rotate_right(18) ^ (w[i - 15] >> 3);
            let s1 = w[i - 2].rotate_right(17) ^ w[i - 2].rotate_right(19) ^ (w[i - 2] >> 10);
            w[i] = w[i - 16]
                .wrapping_add(s0)
                .wrapping_add(w[i - 7])
                .wrapping_add(s1);
        }

        let [mut a, mut b, mut c, mut d, mut e, mut f, mut g, mut hh] = h;
        for i in 0..64 {
            let s1 = e.rotate_right(6) ^ e.rotate_right(11) ^ e.rotate_right(25);
            let ch = (e & f) ^ ((!e) & g);
            let temp1 = hh
                .wrapping_add(s1)
                .wrapping_add(ch)
                .wrapping_add(SHA256_K[i])
                .wrapping_add(w[i]);
            let s0 = a.rotate_right(2) ^ a.rotate_right(13) ^ a.rotate_right(22);
            let maj = (a & b) ^ (a & c) ^ (b & c);
            let temp2 = s0.wrapping_add(maj);

            hh = g;
            g = f;
            f = e;
            e = d.wrapping_add(temp1);
            d = c;
            c = b;
            b = a;
            a = temp1.wrapping_add(temp2);
        }

        h[0] = h[0].wrapping_add(a);
        h[1] = h[1].wrapping_add(b);
        h[2] = h[2].wrapping_add(c);
        h[3] = h[3].wrapping_add(d);
        h[4] = h[4].wrapping_add(e);
        h[5] = h[5].wrapping_add(f);
        h[6] = h[6].wrapping_add(g);
        h[7] = h[7].wrapping_add(hh);
    }

    let mut out = [0u8; 32];
    for (idx, word) in h.iter().enumerate() {
        out[idx * 4..idx * 4 + 4].copy_from_slice(&word.to_be_bytes());
    }
    out
}

fn to_lower_hex(bytes: &[u8; 32]) -> String {
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let mut s = String::with_capacity(64);
    for &b in bytes {
        s.push(HEX[(b >> 4) as usize] as char);
        s.push(HEX[(b & 0x0f) as usize] as char);
    }
    s
}

fn format_seal_code(hex_64: &str) -> String {
    let upper: String = hex_64.chars().take(12).collect::<String>().to_uppercase();
    format!("VRB-{}-{}-{}", &upper[0..4], &upper[4..8], &upper[8..12])
}

fn constant_time_eq_bytes(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut diff = 0u8;
    for (&x, &y) in a.iter().zip(b.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct BriefSealOutput {
    pub sha256: String,
    pub seal_code: String,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct VerifySealOutput {
    pub valid: bool,
    pub expected_sha256: String,
    pub computed_sha256: String,
    pub seal_code: String,
}

pub fn compute_brief_seal_internal(payload_json: &str) -> BriefSealOutput {
    const PREFIX: &[u8] = b"verba-snapshot-v1\n";
    let mut buf = Vec::with_capacity(PREFIX.len() + payload_json.len());
    buf.extend_from_slice(PREFIX);
    buf.extend_from_slice(payload_json.as_bytes());
    let digest = sha256_bytes(&buf);
    let sha256 = to_lower_hex(&digest);
    let seal_code = format_seal_code(&sha256);
    BriefSealOutput { sha256, seal_code }
}

pub fn verify_snapshot_seal_internal(
    payload_json: &str,
    expected_sha256: &str,
) -> VerifySealOutput {
    let normalized_expected = expected_sha256.trim().to_lowercase();
    let computed = compute_brief_seal_internal(payload_json);
    let valid = constant_time_eq_bytes(
        normalized_expected.as_bytes(),
        computed.sha256.as_bytes(),
    );
    VerifySealOutput {
        valid,
        expected_sha256: normalized_expected,
        computed_sha256: computed.sha256,
        seal_code: computed.seal_code,
    }
}

#[wasm_bindgen]
pub fn compute_brief_seal(payload_json: &str) -> String {
    let out = compute_brief_seal_internal(payload_json);
    serde_json::to_string(&out)
        .unwrap_or_else(|e| format!("{{\"error\":\"Serialization failed: {}\"}}", e))
}

#[wasm_bindgen]
pub fn verify_snapshot_seal(payload_json: &str, expected_sha256: &str) -> String {
    let out = verify_snapshot_seal_internal(payload_json, expected_sha256);
    serde_json::to_string(&out)
        .unwrap_or_else(|e| format!("{{\"error\":\"Serialization failed: {}\"}}", e))
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct PiiReplacement {
    pub token: String,
    pub original: String,
    pub kind: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct RedactPiiOutput {
    pub redacted_text: String,
    pub replacements: Vec<PiiReplacement>,
}

fn is_secret_token_char(ch: char) -> bool {
    ch.is_ascii_alphanumeric() || ch == '_' || ch == '-'
}

fn is_gh_token_char(ch: char) -> bool {
    ch.is_ascii_alphanumeric() || ch == '_'
}

fn match_secret_at(chars: &[CharInfo], start: usize, text: &str) -> Option<usize> {
    if start > 0 {
        let prev = chars[start - 1].ch;
        if prev.is_ascii_alphanumeric() || prev == '_' {
            return None;
        }
    }

    let rest = &text[chars[start].byte_start..];
    let (prefix_char_len, min_tail, allow_hyphen) = if rest.starts_with("sk_live_")
        || rest.starts_with("sk_test_")
        || rest.starts_with("pt_live_")
        || rest.starts_with("pt_test_")
    {
        (8usize, 6usize, true)
    } else if rest.starts_with("sk_") {
        (3, 6, true)
    } else if rest.starts_with("sk-") {
        (3, 12, true)
    } else if rest.starts_with("ghp_")
        || rest.starts_with("gho_")
        || rest.starts_with("ghu_")
        || rest.starts_with("ghs_")
        || rest.starts_with("ghr_")
    {
        (4, 8, false)
    } else if rest.starts_with("AIza") {
        (4, 16, true)
    } else {
        return None;
    };

    let mut end = start + prefix_char_len;
    if end > chars.len() {
        return None;
    }

    while end < chars.len() {
        let ch = chars[end].ch;
        let ok = if allow_hyphen {
            is_secret_token_char(ch)
        } else {
            is_gh_token_char(ch)
        };
        if !ok {
            break;
        }
        end += 1;
    }

    while end > start + prefix_char_len && matches!(chars[end - 1].ch, '-' | '_') {
        end -= 1;
    }

    let tail_len = end.saturating_sub(start + prefix_char_len);
    if tail_len < min_tail {
        return None;
    }

    Some(end)
}

fn is_email_local_char(ch: char) -> bool {
    ch.is_ascii_alphanumeric() || matches!(ch, '.' | '_' | '%' | '+' | '-')
}

fn is_valid_email_domain(domain: &str) -> bool {
    if !domain.contains('.') || domain.contains("..") {
        return false;
    }
    let labels: Vec<&str> = domain.split('.').collect();
    if labels.len() < 2 {
        return false;
    }
    for label in &labels {
        if label.is_empty() {
            return false;
        }
        let bytes = label.as_bytes();
        if !bytes[0].is_ascii_alphanumeric() || !bytes[bytes.len() - 1].is_ascii_alphanumeric() {
            return false;
        }
        if !label
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-')
        {
            return false;
        }
    }
    let tld = labels[labels.len() - 1];
    tld.len() >= 2 && tld.chars().all(|c| c.is_ascii_alphabetic())
}

fn match_email_or_upi_at_symbol(
    chars: &[CharInfo],
    at_idx: usize,
    text: &str,
) -> Option<(usize, usize, &'static str)> {
    if at_idx == 0 || at_idx + 1 >= chars.len() {
        return None;
    }

    let mut local_start = at_idx;
    while local_start > 0 && is_email_local_char(chars[local_start - 1].ch) {
        local_start -= 1;
    }
    while local_start < at_idx && !chars[local_start].ch.is_ascii_alphanumeric() {
        local_start += 1;
    }
    if local_start >= at_idx || !chars[at_idx - 1].ch.is_ascii_alphanumeric() {
        return None;
    }
    if local_start > 0 && matches!(chars[local_start - 1].ch, '@' | '/') {
        return None;
    }

    let mut dom_end = at_idx + 1;
    while dom_end < chars.len()
        && (chars[dom_end].ch.is_ascii_alphanumeric()
            || chars[dom_end].ch == '.'
            || chars[dom_end].ch == '-')
    {
        dom_end += 1;
    }
    while dom_end > at_idx + 1 && !chars[dom_end - 1].ch.is_ascii_alphanumeric() {
        dom_end -= 1;
    }
    if dom_end <= at_idx + 1 {
        return None;
    }
    if dom_end < chars.len() && matches!(chars[dom_end].ch, '@' | '/' | '_') {
        return None;
    }

    let local = &text[chars[local_start].byte_start..chars[at_idx - 1].byte_end];
    let domain = &text[chars[at_idx + 1].byte_start..chars[dom_end - 1].byte_end];

    if is_valid_email_domain(domain) {
        return Some((local_start, dom_end, "email"));
    }

    // UPI ID: e.g. rohan@okaxis, clinic@upi, pay@ybl
    let upi_local_ok = local.len() >= 2
        && !local.contains('%')
        && !local.contains('+')
        && !local.contains("..");
    let upi_dom_ok = (2..=30).contains(&domain.len())
        && domain.chars().all(|c| c.is_ascii_alphanumeric())
        && domain.chars().any(|c| c.is_ascii_alphabetic());

    if upi_local_ok && upi_dom_ok {
        return Some((local_start, dom_end, "upi"));
    }

    None
}

fn match_phone_at(chars: &[CharInfo], start: usize) -> Option<usize> {
    if start > 0 {
        let prev = chars[start - 1].ch;
        if prev.is_ascii_alphanumeric()
            || matches!(prev, '/' | ':' | '₹' | '$' | '€' | '£' | ',' | '.' | '_')
        {
            return None;
        }
    }

    let ch = chars[start].ch;
    let is_intl = ch == '+';
    let is_paren = ch == '(';
    if !is_intl && !is_paren && !ch.is_ascii_digit() {
        return None;
    }

    if is_intl && (start + 1 >= chars.len() || !chars[start + 1].ch.is_ascii_digit()) {
        return None;
    }
    if is_paren && (start + 1 >= chars.len() || !chars[start + 1].ch.is_ascii_digit()) {
        return None;
    }

    let mut end = start + if is_intl || is_paren { 1 } else { 0 };
    let mut digits = 0usize;
    let mut last_digit_end = start;
    let mut open_parens = usize::from(is_paren);
    let mut close_parens = 0usize;
    let mut prev_space = false;

    while end < chars.len() {
        let cur = chars[end].ch;
        if cur.is_ascii_digit() {
            digits += 1;
            end += 1;
            last_digit_end = end;
            prev_space = false;
        } else if cur == ' ' {
            if prev_space || digits == 0 {
                break;
            }
            prev_space = true;
            end += 1;
        } else if cur == '-' {
            if digits == 0 || prev_space {
                break;
            }
            prev_space = false;
            end += 1;
        } else if cur == '(' && is_intl && digits >= 1 && digits <= 3 && open_parens == 0 {
            open_parens += 1;
            prev_space = false;
            end += 1;
        } else if cur == ')' && open_parens == 1 && close_parens == 0 && digits >= 2 && digits <= 6
        {
            close_parens += 1;
            prev_space = false;
            end += 1;
        } else {
            break;
        }
    }

    let final_end = last_digit_end;
    if final_end <= start || open_parens != close_parens {
        return None;
    }

    if final_end < chars.len() {
        let next = chars[final_end].ch;
        let next_is_digit = final_end + 1 < chars.len() && chars[final_end + 1].ch.is_ascii_digit();
        if next.is_ascii_alphanumeric()
            || matches!(next, '%' | '/' | ':' | '_')
            || (matches!(next, ',' | '.') && next_is_digit)
        {
            return None;
        }
    }

    if is_intl {
        if (10..=15).contains(&digits) {
            return Some(final_end);
        }
        return None;
    }

    if is_paren {
        if (10..=12).contains(&digits) {
            return Some(final_end);
        }
        return None;
    }

    // Domestic Indian mobile (10 digits starting 6-9, or 0 + 10 digits starting 6-9)
    // or hyphen-grouped 10-digit number (e.g. 415-555-0199).
    let first_digit = chars[start].ch;
    let has_hyphen = chars[start..final_end].iter().any(|c| c.ch == '-');
    let indian_mobile_10 = digits == 10 && matches!(first_digit, '6'..='9');
    let indian_mobile_0 = digits == 11
        && first_digit == '0'
        && start + 1 < final_end
        && matches!(chars[start + 1].ch, '6'..='9');
    let hyphenated_10 = digits == 10 && has_hyphen;

    if indian_mobile_10 || indian_mobile_0 || hyphenated_10 {
        return Some(final_end);
    }

    None
}

pub fn redact_pii_internal(text: &str) -> RedactPiiOutput {
    if text.is_empty() {
        return RedactPiiOutput {
            redacted_text: String::new(),
            replacements: Vec::new(),
        };
    }

    let chars = collect_char_info(text);
    let mut matches: Vec<(usize, usize, &'static str)> = Vec::new();

    // Pass 1: Collect high-priority secrets, emails, and UPI IDs
    let mut i = 0usize;
    while i < chars.len() {
        if let Some(end) = match_secret_at(&chars, i, text) {
            matches.push((i, end, "secret"));
            i = end;
            continue;
        }
        if chars[i].ch == '@' {
            if let Some((start, end, kind)) = match_email_or_upi_at_symbol(&chars, i, text) {
                let overlaps = matches.iter().any(|&(ms, me, _)| start < me && end > ms);
                if !overlaps {
                    matches.push((start, end, kind));
                    i = end;
                    continue;
                }
            }
        }
        i += 1;
    }

    // Pass 2: Collect phone numbers outside already-matched spans
    i = 0;
    while i < chars.len() {
        if let Some(&(ms, me, _)) = matches.iter().find(|&&(ms, me, _)| i >= ms && i < me) {
            i = me.max(ms + 1);
            continue;
        }
        if let Some(end) = match_phone_at(&chars, i) {
            let overlaps = matches.iter().any(|&(ms, me, _)| i < me && end > ms);
            if !overlaps {
                matches.push((i, end, "phone"));
                i = end;
                continue;
            }
        }
        i += 1;
    }

    if matches.is_empty() {
        return RedactPiiOutput {
            redacted_text: text.to_string(),
            replacements: Vec::new(),
        };
    }

    matches.sort_by_key(|m| m.0);

    let mut email_count = 0usize;
    let mut phone_count = 0usize;
    let mut upi_count = 0usize;
    let mut secret_count = 0usize;
    let mut replacements: Vec<PiiReplacement> = Vec::new();
    let mut redacted_text = String::with_capacity(text.len());
    let mut cursor_byte = 0usize;

    for (start_idx, end_idx, kind) in matches {
        let byte_start = chars[start_idx].byte_start;
        let byte_end = chars[end_idx - 1].byte_end;
        let original = &text[byte_start..byte_end];

        let token = if let Some(existing) = replacements
            .iter()
            .find(|r| r.original == original && r.kind == kind)
        {
            existing.token.clone()
        } else {
            let tok = match kind {
                "email" => {
                    email_count += 1;
                    format!("[EMAIL_{email_count}]")
                }
                "phone" => {
                    phone_count += 1;
                    format!("[PHONE_{phone_count}]")
                }
                "upi" => {
                    upi_count += 1;
                    format!("[UPI_{upi_count}]")
                }
                _ => {
                    secret_count += 1;
                    format!("[SECRET_{secret_count}]")
                }
            };
            replacements.push(PiiReplacement {
                token: tok.clone(),
                original: original.to_string(),
                kind: kind.to_string(),
            });
            tok
        };

        redacted_text.push_str(&text[cursor_byte..byte_start]);
        redacted_text.push_str(&token);
        cursor_byte = byte_end;
    }

    redacted_text.push_str(&text[cursor_byte..]);

    RedactPiiOutput {
        redacted_text,
        replacements,
    }
}

#[wasm_bindgen]
pub fn redact_pii(text: &str) -> String {
    let out = redact_pii_internal(text);
    serde_json::to_string(&out)
        .unwrap_or_else(|e| format!("{{\"error\":\"Serialization failed: {}\"}}", e))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn slice_utf16(text: &str, span: [usize; 2]) -> String {
        let units: Vec<u16> = text.encode_utf16().collect();
        String::from_utf16(&units[span[0]..span[1]]).unwrap()
    }

    #[test]
    fn exact_match_and_utf16_spans() {
        let source = "🚀 We need a booking calendar and Stripe checkout.";
        let draft = serde_json::json!({
            "requirements": [
                {
                    "title": "Booking calendar",
                    "category": "Core Features",
                    "status": "Confirmed",
                    "quote": "booking calendar",
                    "note": "Explicitly requested."
                },
                {
                    "title": "Stripe checkout",
                    "category": "Payments",
                    "status": "Confirmed",
                    "quote": "Stripe checkout",
                    "note": "Payment provider named."
                }
            ]
        })
        .to_string();

        let res = verify_extraction_internal(source, &draft).unwrap();
        assert_eq!(res.summary.confirmed_count, 2);
        assert_eq!(res.summary.verified_quote_count, 2);
        assert_eq!(res.summary.downgraded_count, 0);
        assert_eq!(res.requirements[0].match_score, 1.0);
        assert_eq!(res.requirements[0].original_status, RequirementStatus::Confirmed);

        let span0 = res.requirements[0].span.unwrap();
        let span1 = res.requirements[1].span.unwrap();
        assert_eq!(slice_utf16(source, span0), "booking calendar");
        assert_eq!(slice_utf16(source, span1), "Stripe checkout");
    }

    #[test]
    fn smart_quote_and_em_dash_normalization() {
        let source = "Client wrote: “Build a mobile—ready dashboard” with ‘CSV export’.";
        let draft = serde_json::json!({
            "requirements": [
                {
                    "title": "Mobile-ready dashboard",
                    "category": "Dashboard",
                    "status": "Confirmed",
                    "quote": "\"Build a mobile-ready dashboard\"",
                    "note": "Smart quotes and em-dash normalized."
                },
                {
                    "title": "CSV export",
                    "category": "Export",
                    "status": "Confirmed",
                    "quote": "'CSV export'",
                    "note": "Single curly quotes normalized."
                }
            ]
        })
        .to_string();

        let res = verify_extraction_internal(source, &draft).unwrap();
        assert_eq!(res.summary.confirmed_count, 2);
        assert!(res.requirements[0].quote_verified);
        assert!(res.requirements[1].quote_verified);
        assert_eq!(
            slice_utf16(source, res.requirements[0].span.unwrap()),
            "Build a mobile—ready dashboard"
        );
        assert_eq!(
            slice_utf16(source, res.requirements[1].span.unwrap()),
            "CSV export"
        );
    }

    #[test]
    fn whitespace_case_and_outer_punctuation_normalization() {
        let source = "Client says:   “WE NEED   A   CONTACT FORM!!”   for leads.";
        let draft = serde_json::json!({
            "requirements": [
                {
                    "title": "Contact form",
                    "category": "Core Features",
                    "status": "Confirmed",
                    "quote": "\"we need a contact form,\"",
                    "note": "Matches after normalization."
                }
            ]
        })
        .to_string();

        let res = verify_extraction_internal(source, &draft).unwrap();
        assert_eq!(res.requirements[0].status, RequirementStatus::Confirmed);
        assert!(res.requirements[0].quote_verified);
        assert!(!res.requirements[0].downgraded_by_guardrail);
        assert_eq!(res.requirements[0].match_score, 1.0);
        assert_eq!(
            slice_utf16(source, res.requirements[0].span.unwrap()),
            "WE NEED   A   CONTACT FORM"
        );
    }

    #[test]
    fn paraphrase_downgrade_to_unclear_above_threshold() {
        let source = "We want a web portal with an order tracking dashboard and invoice downloads.";
        let draft = serde_json::json!({
            "requirements": [
                {
                    "title": "Order tracking dashboard",
                    "category": "Dashboard",
                    "status": "Confirmed",
                    "quote": "order tracking dashboard module",
                    "note": "Paraphrased with 3/4 = 75% token overlap."
                }
            ]
        })
        .to_string();

        let res = verify_extraction_internal(source, &draft).unwrap();
        let req = &res.requirements[0];
        assert_eq!(req.original_status, RequirementStatus::Confirmed);
        assert_eq!(req.status, RequirementStatus::Unclear);
        assert!(req.downgraded_by_guardrail);
        assert!(!req.quote_verified);
        assert!(req.match_score >= 0.55);
        assert!(req
            .guardrail_reason
            .as_deref()
            .unwrap()
            .contains("Paraphrased wording"));
    }

    #[test]
    fn hallucination_downgrade_to_missing_below_threshold() {
        let source = "We want a landing page with a contact form.";
        let draft = serde_json::json!({
            "requirements": [
                {
                    "title": "HIPAA Biometric SSO",
                    "category": "Security",
                    "status": "Confirmed",
                    "quote": "mandatory HIPAA biometric SSO audit trail",
                    "note": "Completely hallucinated."
                },
                {
                    "title": "Analytics & billing",
                    "category": "Billing",
                    "status": "Confirmed",
                    "quote": "landing subscription invoice ledger gateway",
                    "note": "1/5 = 20% overlap -> below 0.55."
                }
            ]
        })
        .to_string();

        let res = verify_extraction_internal(source, &draft).unwrap();
        assert_eq!(res.summary.downgraded_count, 2);

        for req in &res.requirements {
            assert_eq!(req.original_status, RequirementStatus::Confirmed);
            assert_eq!(req.status, RequirementStatus::Missing);
            assert!(req.downgraded_by_guardrail);
            assert!(req.match_score < 0.55);
            assert!(req
                .guardrail_reason
                .as_deref()
                .unwrap()
                .contains("Unverified claim"));
        }
    }

    #[test]
    fn empty_quote_confirmed_downgrades_to_missing() {
        let source = "Need a landing page.";
        let draft = serde_json::json!({
            "requirements": [
                {
                    "title": "CRM sync",
                    "category": "Integrations",
                    "status": "Confirmed",
                    "quote": "   ",
                    "note": "No quote."
                }
            ]
        })
        .to_string();

        let res = verify_extraction_internal(source, &draft).unwrap();
        assert_eq!(res.requirements[0].status, RequirementStatus::Missing);
        assert_eq!(res.requirements[0].match_score, 0.0);
        assert!(res.requirements[0].downgraded_by_guardrail);
    }

    #[test]
    fn vague_terms_expanded_categories_and_prompts() {
        let source = "We probably want a minimal, intuitive, seamless, scalable portal—budget-friendly or cheap, maybe around ₹50,000, launch eventually or TBD, similar to Stripe.";
        let out = scan_vague_terms_internal(source);

        let norms: Vec<&str> = out
            .terms
            .iter()
            .map(|t| t.normalized_term.as_str())
            .collect();

        for expected in [
            "probably",
            "minimal",
            "intuitive",
            "seamless",
            "scalable",
            "budget-friendly",
            "cheap",
            "maybe",
            "around N",
            "eventually",
            "tbd",
            "similar to",
        ] {
            assert!(
                norms.contains(&expected),
                "Missing expected vague term: {expected} in {norms:?}"
            );
        }

        for item in &out.terms {
            assert!(!item.prompt.is_empty());
            assert!(!item.category.is_empty());
            assert_eq!(slice_utf16(source, item.span), item.term);
        }
    }

    #[test]
    fn vague_terms_word_boundary_no_false_positives() {
        let source = "Our monsoon sale campaign needs a breakfast menu, basically standardized templates, and faster loading.";
        let out = scan_vague_terms_internal(source);

        let norms: Vec<&str> = out
            .terms
            .iter()
            .map(|t| t.normalized_term.as_str())
            .collect();

        assert!(!norms.contains(&"soon"), "monsoon should not trigger soon");
        assert!(!norms.contains(&"fast"), "breakfast/faster should not trigger fast");
        assert!(!norms.contains(&"basic"), "basically should not trigger basic");
        assert!(!norms.contains(&"standard"), "standardized should not trigger standard");
    }

    #[test]
    fn vague_terms_multibyte_utf16_offsets() {
        let source = "[12/29, 7:15 PM] Client 🚀: Need a modern site — around ₹75k, user-friendly & professional!";
        let out = scan_vague_terms_internal(source);

        let norms: Vec<&str> = out
            .terms
            .iter()
            .map(|t| t.normalized_term.as_str())
            .collect();
        assert!(norms.contains(&"modern"));
        assert!(norms.contains(&"around N"));
        assert!(norms.contains(&"user-friendly"));
        assert!(norms.contains(&"professional"));

        for item in &out.terms {
            assert_eq!(slice_utf16(source, item.span), item.term);
        }
    }

    #[test]
    fn vague_terms_no_overlapping_spans() {
        let source = "Make something like Airbnb ASAP, user-friendly, budget-friendly, and reasonable etc.";
        let out = scan_vague_terms_internal(source);

        for pair in out.terms.windows(2) {
            assert!(
                pair[0].span[1] <= pair[1].span[0],
                "Overlapping spans detected: {:?} and {:?}",
                pair[0],
                pair[1]
            );
        }

        let norms: Vec<&str> = out
            .terms
            .iter()
            .map(|t| t.normalized_term.as_str())
            .collect();
        assert!(norms.contains(&"something like"));
        assert!(norms.contains(&"asap"));
        assert!(norms.contains(&"user-friendly"));
        assert!(norms.contains(&"budget-friendly"));
        assert!(norms.contains(&"reasonable"));
        assert!(norms.contains(&"etc."));
    }

    #[test]
    fn compute_readiness_all_tbc_and_missing_scores_low() {
        let verified = serde_json::json!({
            "requirements": [
                { "status": "Missing", "downgraded_by_guardrail": true },
                { "status": "Missing", "downgraded_by_guardrail": false }
            ]
        })
        .to_string();

        let brief = serde_json::json!({
            "goal": "To be confirmed",
            "target_users": "To be confirmed",
            "scope": "To be confirmed",
            "deliverables": ["To be confirmed"],
            "timeline": "To be confirmed",
            "content_ownership": "To be confirmed",
            "acceptance_criteria": "To be confirmed"
        })
        .to_string();

        let readiness = compute_readiness_internal(&verified, &brief).unwrap();
        assert_eq!(readiness.score, 0);
        assert_eq!(readiness.tbc_fields, 7);
        assert_eq!(readiness.missing, 2);
        assert_eq!(readiness.downgraded, 1);
        assert_eq!(readiness.blocking_unknowns, 9);
    }

    #[test]
    fn compute_readiness_fully_confirmed_and_resolved_scores_100() {
        let verified = serde_json::json!({
            "requirements": [
                { "status": "Confirmed", "downgraded_by_guardrail": false },
                { "status": "Confirmed", "downgraded_by_guardrail": false }
            ]
        })
        .to_string();

        let brief = serde_json::json!({
            "goal": "Launch dental clinic booking portal",
            "target_users": "Patients and clinic receptionists",
            "scope": "Appointment calendar and contact form",
            "deliverables": [
                { "text": "Booking flow", "checked": true }
            ],
            "timeline": "4 weeks (launch Nov 1)",
            "content_ownership": "Client supplies clinic photos and bio copy",
            "acceptance_criteria": "Lighthouse mobile score >= 90 and booking email verified"
        })
        .to_string();

        let readiness = compute_readiness_internal(&verified, &brief).unwrap();
        assert_eq!(readiness.score, 100);
        assert_eq!(readiness.confirmed, 2);
        assert_eq!(readiness.tbc_fields, 0);
        assert_eq!(readiness.blocking_unknowns, 0);
    }

    #[test]
    fn compute_readiness_improves_as_tbc_fields_are_resolved() {
        let verified = serde_json::json!({
            "requirements": [
                { "status": "Confirmed", "downgraded_by_guardrail": false },
                { "status": "Unclear", "downgraded_by_guardrail": false }
            ]
        })
        .to_string();

        let partial_brief = serde_json::json!({
            "goal": "Build invoice SaaS",
            "target_users": "To be confirmed",
            "scope": "Stripe billing",
            "deliverables": ["Stripe checkout"],
            "timeline": "To be confirmed",
            "content_ownership": "To be confirmed",
            "acceptance_criteria": "To be confirmed"
        })
        .to_string();

        let fuller_brief = serde_json::json!({
            "goal": "Build invoice SaaS",
            "target_users": "Freelance designers",
            "scope": "Stripe billing",
            "deliverables": ["Stripe checkout"],
            "timeline": "6 weeks",
            "content_ownership": "Client supplies onboarding copy",
            "acceptance_criteria": "End-to-end Stripe test mode checkout passes"
        })
        .to_string();

        let before = compute_readiness_internal(&verified, &partial_brief).unwrap();
        let after = compute_readiness_internal(&verified, &fuller_brief).unwrap();

        assert!(after.score > before.score);
        assert_eq!(before.tbc_fields, 4);
        assert_eq!(after.tbc_fields, 0);
    }

    #[test]
    fn contradiction_timeline_conflict_sample4() {
        let source = "[12/29, 7:15 PM] Rohan (Client): Hey! 🚀 Need a “modern”, user-friendly booking portal for our yoga studio — budget is around ₹45k.\n[12/29, 7:16 PM] Rohan (Client): Must have online class booking, Razorpay checkout, and a clean instructor profile page like Mindbody.\n[12/29, 7:17 PM] Rohan (Client): Ideally need it live next Friday, though honestly flexible on launch date if copy takes longer.";
        let out = scan_contradictions_internal(source);

        assert_eq!(out.count, 1);
        let item = &out.contradictions[0];
        assert_eq!(item.category, "timeline");
        assert_eq!(item.quote_a, "next Friday");
        assert_eq!(item.quote_b, "flexible on launch date");
        assert_eq!(slice_utf16(source, item.span_a), "next Friday");
        assert_eq!(slice_utf16(source, item.span_b), "flexible on launch date");
        assert!(item.span_a[1] <= item.span_b[0]);
    }

    #[test]
    fn contradiction_budget_vs_scope() {
        let source = "We have a low budget (under ₹10k) and need custom AI recommendations plus a real-time dashboard.";
        let out = scan_contradictions_internal(source);

        assert_eq!(out.count, 1);
        let item = &out.contradictions[0];
        assert_eq!(item.category, "budget");
        assert_eq!(slice_utf16(source, item.span_a), item.quote_a);
        assert_eq!(slice_utf16(source, item.span_b), item.quote_b);
        assert!(item.span_a[1] <= item.span_b[0]);
    }

    #[test]
    fn contradiction_scope_minimal_vs_multisystem() {
        let source = "Just a simple brochure site — also include a booking system and admin dashboard.";
        let out = scan_contradictions_internal(source);

        assert_eq!(out.count, 1);
        let item = &out.contradictions[0];
        assert_eq!(item.category, "scope");
        assert_eq!(item.quote_a, "Just a simple");
        assert_eq!(item.quote_b, "booking system");
        assert_eq!(slice_utf16(source, item.span_a), "Just a simple");
        assert_eq!(slice_utf16(source, item.span_b), "booking system");
    }

    #[test]
    fn contradiction_non_conflicting_returns_empty() {
        let source = "We need a booking calendar and Stripe checkout in 4 weeks. Not urgent and no rush if QA needs extra days; minimal budget is fine for Phase 1 copy.";
        let out = scan_contradictions_internal(source);
        assert_eq!(out.count, 0);
        assert!(out.contradictions.is_empty());
    }

    #[test]
    fn contradiction_multibyte_utf16_spans() {
        let source = "🚀 “Tight budget” around ₹15k — but we want an enterprise mobile app tomorrow, no rush though!";
        let out = scan_contradictions_internal(source);

        assert_eq!(out.count, 2);
        for item in &out.contradictions {
            assert_eq!(slice_utf16(source, item.span_a), item.quote_a);
            assert_eq!(slice_utf16(source, item.span_b), item.quote_b);
            assert!(
                item.span_a[1] <= item.span_b[0] || item.span_b[1] <= item.span_a[0]
            );
        }
    }

    #[test]
    fn numeric_guard_catches_fabricated_currency() {
        let source = "Need a modern website for our yoga studio.";
        let draft = serde_json::json!({
            "requirements": [
                {
                    "title": "Approved project budget",
                    "category": "Budget",
                    "status": "Confirmed",
                    "quote": "Budget approved at $18,000 with signed contract",
                    "note": "Invented budget."
                }
            ]
        })
        .to_string();

        let res = verify_extraction_internal(source, &draft).unwrap();
        let req = &res.requirements[0];
        assert_eq!(req.status, RequirementStatus::Missing);
        assert!(req.downgraded_by_guardrail);
        assert!(req.numeric_mismatch);
        assert!(req
            .guardrail_reason
            .as_deref()
            .unwrap()
            .contains("$18,000"));
    }

    #[test]
    fn numeric_guard_shorthand_45k_matches_45000() {
        let source = "Budget is around ₹45k for our booking portal.";
        let draft = serde_json::json!({
            "requirements": [
                {
                    "title": "Booking portal (45,000 INR)",
                    "category": "Budget",
                    "status": "Confirmed",
                    "quote": "Budget is around ₹45k",
                    "note": "Matches shorthand."
                }
            ]
        })
        .to_string();

        let res = verify_extraction_internal(source, &draft).unwrap();
        let req = &res.requirements[0];
        assert_eq!(req.status, RequirementStatus::Confirmed);
        assert!(!req.downgraded_by_guardrail);
        assert!(!req.numeric_mismatch);
    }

    #[test]
    fn numeric_guard_catches_fabricated_duration_even_with_verbatim_quote() {
        let source = "We need a booking portal soon.";
        let draft = serde_json::json!({
            "requirements": [
                {
                    "title": "Booking portal in 2 weeks",
                    "category": "Timeline",
                    "status": "Confirmed",
                    "quote": "booking portal",
                    "summary": "Delivered within 2 weeks.",
                    "note": "Invented deadline."
                }
            ]
        })
        .to_string();

        let res = verify_extraction_internal(source, &draft).unwrap();
        let req = &res.requirements[0];
        assert_eq!(req.status, RequirementStatus::Unclear);
        assert!(req.downgraded_by_guardrail);
        assert!(req.numeric_mismatch);
        assert!(req.quote_verified);
        assert!(req
            .guardrail_reason
            .as_deref()
            .unwrap()
            .contains("2 weeks"));
    }

    #[test]
    fn preflight_scan_sample4_vague_and_conflict() {
        let sample4 = "[12/29, 7:15 PM] Rohan (Client): Hey! 🚀 Need a “modern”, user-friendly booking portal for our yoga studio — budget is around ₹45k.\n[12/29, 7:16 PM] Rohan (Client): Must have online class booking, Razorpay checkout, and a clean instructor profile page like Mindbody.\n[12/29, 7:17 PM] Rohan (Client): Ideally need it live next Friday, though honestly flexible on launch date if copy takes longer.";
        let out = preflight_scan_internal(sample4);

        assert!(out.vague_count >= 5);
        assert_eq!(out.contradiction_count, 1);
        assert!(out.sample_vague.len() <= 3 && !out.sample_vague.is_empty());
        assert_eq!(out.conflict_categories, vec!["timeline".to_string()]);
        assert!(out.char_count > 100);
        assert!(out.word_count > 30);
    }

    #[test]
    fn preflight_scan_empty_and_short_edge_cases() {
        let empty = preflight_scan_internal("");
        assert_eq!(empty.vague_count, 0);
        assert_eq!(empty.contradiction_count, 0);
        assert_eq!(empty.char_count, 0);
        assert_eq!(empty.word_count, 0);
        assert!(empty.sample_vague.is_empty());
        assert!(empty.conflict_categories.is_empty());

        let short = preflight_scan_internal("   hi  ");
        assert_eq!(short.vague_count, 0);
        assert_eq!(short.contradiction_count, 0);
        assert_eq!(short.word_count, 1);
    }

    fn mk_readiness(score: u8, tbc_fields: usize) -> String {
        serde_json::json!({
            "score": score,
            "confirmed": 1,
            "unclear": 1,
            "missing": 1,
            "downgraded": 0,
            "tbc_fields": tbc_fields,
            "blocking_unknowns": tbc_fields + 1
        })
        .to_string()
    }

    #[test]
    fn diff_revisions_readiness_jump_and_newly_confirmed() {
        let prev_reqs = serde_json::json!({
            "requirements": [
                { "title": "Booking & scheduling flow", "category": "Core Features", "status": "Unclear", "quote": "booking portal", "quote_verified": true },
                { "title": "Concrete launch timeline & milestones", "category": "Timeline", "status": "Missing", "quote": "", "quote_verified": false }
            ]
        })
        .to_string();
        let next_reqs = serde_json::json!({
            "requirements": [
                { "title": "Online class booking flow", "category": "Core Features", "status": "Confirmed", "quote": "online class booking calendar", "quote_verified": true },
                { "title": "Concrete launch timeline & milestones", "category": "Timeline", "status": "Confirmed", "quote": "25 Jan 2027", "quote_verified": true }
            ]
        })
        .to_string();

        let diff = diff_revisions_internal(
            &prev_reqs,
            &next_reqs,
            &mk_readiness(42, 4),
            &mk_readiness(86, 1),
            "[]",
            "[]",
        )
        .unwrap();

        assert_eq!(diff.readiness_before, 42);
        assert_eq!(diff.readiness_after, 86);
        assert_eq!(diff.readiness_delta, 44);
        assert_eq!(diff.tbc_delta, -3);
        assert_eq!(diff.confirmed_before, 0);
        assert_eq!(diff.confirmed_after, 2);
        assert_eq!(diff.newly_confirmed.len(), 2);
        assert_eq!(diff.upgraded_items.len(), 2);
        assert!(diff.scope_additions.is_empty());
    }

    #[test]
    fn diff_revisions_resolved_timeline_contradiction() {
        let sample4 = "[12/29, 7:17 PM] Rohan (Client): Ideally need it live next Friday, though honestly flexible on launch date.";
        let reply = "[12/30, 10:12 AM] Rohan (Client): Launch date is locked for 25 Jan 2027.";
        let prev_conflicts = scan_contradictions(sample4);
        let next_conflicts = scan_contradictions(reply);

        let diff = diff_revisions_internal(
            "[]",
            "[]",
            &mk_readiness(40, 4),
            &mk_readiness(72, 2),
            &prev_conflicts,
            &next_conflicts,
        )
        .unwrap();

        assert_eq!(diff.resolved_conflicts.len(), 1);
        assert_eq!(diff.resolved_conflicts[0].category, "timeline");
        assert!(diff.new_conflicts.is_empty());
    }

    #[test]
    fn diff_revisions_regression_confirmed_to_missing() {
        let prev_reqs = serde_json::json!([
            { "title": "Razorpay checkout", "category": "Payments", "status": "Confirmed", "quote": "Razorpay checkout", "quote_verified": true }
        ])
        .to_string();
        let next_reqs = serde_json::json!([
            { "title": "Razorpay checkout", "category": "Payments", "status": "Missing", "quote": "", "quote_verified": false, "downgraded_by_guardrail": true }
        ])
        .to_string();

        let diff = diff_revisions_internal(
            &prev_reqs,
            &next_reqs,
            &mk_readiness(70, 2),
            &mk_readiness(45, 3),
            "[]",
            "[]",
        )
        .unwrap();

        assert_eq!(diff.upgraded_items.len(), 1);
        assert_eq!(diff.upgraded_items[0].kind, "regressed");
        assert_eq!(diff.upgraded_items[0].from_status, RequirementStatus::Confirmed);
        assert_eq!(diff.upgraded_items[0].to_status, RequirementStatus::Missing);
        assert_eq!(diff.downgraded_after, 1);
    }

    #[test]
    fn diff_revisions_scope_addition_detection() {
        let prev_reqs = serde_json::json!([
            { "title": "Razorpay checkout", "category": "Payments", "status": "Confirmed", "quote": "Razorpay checkout", "quote_verified": true }
        ])
        .to_string();
        let next_reqs = serde_json::json!([
            { "title": "Razorpay checkout", "category": "Payments", "status": "Confirmed", "quote": "Razorpay checkout", "quote_verified": true },
            { "title": "UPI payment link", "category": "Payments", "status": "Confirmed", "quote": "simple UPI payment link", "quote_verified": true }
        ])
        .to_string();

        let diff = diff_revisions_internal(
            &prev_reqs,
            &next_reqs,
            &mk_readiness(60, 2),
            &mk_readiness(75, 1),
            "[]",
            "[]",
        )
        .unwrap();

        assert_eq!(diff.scope_additions.len(), 1);
        assert_eq!(diff.scope_additions[0].title, "UPI payment link");
        assert_eq!(diff.newly_confirmed.len(), 1);
        assert_eq!(diff.newly_confirmed[0].title, "UPI payment link");
    }

    #[test]
    fn diff_revisions_identical_revisions_zero_deltas() {
        let reqs = serde_json::json!([
            { "title": "Booking portal", "category": "Web Platform", "status": "Confirmed", "quote": "booking portal", "quote_verified": true }
        ])
        .to_string();
        let readiness = mk_readiness(65, 2);

        let diff = diff_revisions_internal(&reqs, &reqs, &readiness, &readiness, "[]", "[]").unwrap();

        assert_eq!(diff.readiness_delta, 0);
        assert_eq!(diff.tbc_delta, 0);
        assert!(diff.newly_confirmed.is_empty());
        assert!(diff.upgraded_items.is_empty());
        assert!(diff.scope_additions.is_empty());
        assert!(diff.removed_or_deferred.is_empty());
        assert!(diff.resolved_conflicts.is_empty());
        assert!(diff.new_conflicts.is_empty());
    }

    #[test]
    fn sha256_official_nist_vectors() {
        assert_eq!(
            to_lower_hex(&sha256_bytes(b"")),
            "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
        );
        assert_eq!(
            to_lower_hex(&sha256_bytes(b"abc")),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
        assert_eq!(
            to_lower_hex(&sha256_bytes(
                b"abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq"
            )),
            "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1"
        );
    }

    #[test]
    fn compute_brief_seal_determinism_and_format() {
        let payload = r#"{"goal":"Launch yoga portal","budget":"₹45,000"}"#;
        let a = compute_brief_seal_internal(payload);
        let b = compute_brief_seal_internal(payload);

        assert_eq!(a, b);
        assert_eq!(a.sha256.len(), 64);
        assert!(a.sha256.chars().all(|c| c.is_ascii_hexdigit() && !c.is_uppercase()));
        assert!(a.seal_code.starts_with("VRB-"));
        assert_eq!(a.seal_code.len(), 18);
    }

    #[test]
    fn verify_snapshot_seal_valid_match() {
        let payload = r#"{"revisions":[{"roundNumber":1}],"brief":{"goal":"Dental site"}}"#;
        let seal = compute_brief_seal_internal(payload);
        let padded_upper = format!("  {}  ", seal.sha256.to_uppercase());

        let verified = verify_snapshot_seal_internal(payload, &padded_upper);
        assert!(verified.valid);
        assert_eq!(verified.expected_sha256, seal.sha256);
        assert_eq!(verified.computed_sha256, seal.sha256);
        assert_eq!(verified.seal_code, seal.seal_code);
    }

    #[test]
    fn verify_snapshot_seal_detects_single_char_tamper() {
        let original = r#"{"budget":"₹45,000","timeline":"25 Jan 2027"}"#;
        let tampered = r#"{"budget":"₹4,500","timeline":"25 Jan 2027"}"#;
        let seal = compute_brief_seal_internal(original);

        let res = verify_snapshot_seal_internal(tampered, &seal.sha256);
        assert!(!res.valid);
        assert_eq!(res.expected_sha256, seal.sha256);
        assert_ne!(res.computed_sha256, seal.sha256);
    }

    #[test]
    fn verify_snapshot_seal_multibyte_utf8_consistency() {
        let payload = r#"{"text":"🚀 “Modern” yoga portal — around ₹45,000"}"#;
        let seal = compute_brief_seal_internal(payload);
        let check = verify_snapshot_seal_internal(payload, &seal.sha256);

        assert!(check.valid);
        assert_eq!(check.computed_sha256, seal.sha256);
    }

    #[test]
    fn redact_pii_emails_phones_upi_and_secrets() {
        let input = "Hi! Reach me at rohan.sharma@studio.co.in or backup@agency.io, call +91 98765 43210 or 9811122233, pay via clinic@okaxis, key sk_live_51Abcdef12345678 and ghp_ABCDEF1234567890.";
        let out = redact_pii_internal(input);

        assert!(!out.redacted_text.contains("rohan.sharma@studio.co.in"));
        assert!(!out.redacted_text.contains("backup@agency.io"));
        assert!(!out.redacted_text.contains("+91 98765 43210"));
        assert!(!out.redacted_text.contains("9811122233"));
        assert!(!out.redacted_text.contains("clinic@okaxis"));
        assert!(!out.redacted_text.contains("sk_live_51Abcdef12345678"));
        assert!(!out.redacted_text.contains("ghp_ABCDEF1234567890"));

        assert!(out.redacted_text.contains("[EMAIL_1]"));
        assert!(out.redacted_text.contains("[EMAIL_2]"));
        assert!(out.redacted_text.contains("[PHONE_1]"));
        assert!(out.redacted_text.contains("[PHONE_2]"));
        assert!(out.redacted_text.contains("[UPI_1]"));
        assert!(out.redacted_text.contains("[SECRET_1]"));
        assert!(out.redacted_text.contains("[SECRET_2]"));
        assert_eq!(out.replacements.len(), 7);
    }

    #[test]
    fn redact_pii_no_false_positives_on_budgets_dates_or_css() {
        let input = "[12/29, 7:15 PM] Budget is ₹45,000 or $18,000, target launch 25 Jan 2027, @media print safe.";
        let out = redact_pii_internal(input);

        assert_eq!(out.redacted_text, input);
        assert!(out.replacements.is_empty());
    }

    #[test]
    fn redact_pii_reuses_token_and_preserves_multibyte_utf8() {
        let input = "🚀 Email ceo@acme.dev (again ceo@acme.dev), UPI pay@ybl, and AIzaSyDummyKeyValue1234567890.";
        let out = redact_pii_internal(input);

        assert_eq!(
            out.redacted_text,
            "🚀 Email [EMAIL_1] (again [EMAIL_1]), UPI [UPI_1], and [SECRET_1]."
        );
        assert_eq!(out.replacements.len(), 3);
        assert_eq!(out.replacements[0].kind, "email");
        assert_eq!(out.replacements[1].kind, "upi");
        assert_eq!(out.replacements[2].kind, "secret");
    }
}
