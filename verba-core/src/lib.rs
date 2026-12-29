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
}

#[derive(Debug, Clone, Deserialize)]
#[serde(untagged)]
enum DraftInput {
    Wrapped {
        requirements: Vec<DraftRequirement>,
    },
    List(Vec<DraftRequirement>),
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct VerifiedRequirement {
    pub title: String,
    pub category: String,
    pub status: RequirementStatus,
    pub original_status: RequirementStatus,
    pub quote: String,
    pub note: String,
    pub quote_verified: bool,
    pub span: Option<[usize; 2]>,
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
    pub span: [usize; 2],
    pub prompt: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct VagueScanOutput {
    pub terms: Vec<VagueTermMatch>,
    pub count: usize,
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

fn extract_significant_tokens(text: &str) -> HashSet<String> {
    const STOPWORDS: &[&str] = &[
        "the", "and", "for", "with", "that", "this", "from", "need", "want", "should", "will",
        "have", "has", "are", "was", "were", "can", "could", "would", "into", "your", "our",
        "their", "about", "make", "build", "create",
    ];
    let stopwords: HashSet<&str> = STOPWORDS.iter().copied().collect();

    text.split(|c: char| !c.is_alphanumeric())
        .filter_map(|raw| {
            let lower = raw.to_lowercase();
            if lower.len() >= 3 && !stopwords.contains(lower.as_str()) {
                Some(lower)
            } else {
                None
            }
        })
        .collect()
}

fn tokens_match(a: &str, b: &str) -> bool {
    if a == b {
        return true;
    }
    let a_stem = a.trim_end_matches('s');
    let b_stem = b.trim_end_matches('s');
    a_stem.len() >= 4 && a_stem == b_stem
}

fn is_partially_related(original_text: &str, quote: &str, title: &str) -> bool {
    let source_tokens = extract_significant_tokens(original_text);
    if source_tokens.is_empty() {
        return false;
    }

    let count_matches = |tokens: &HashSet<String>| -> usize {
        tokens
            .iter()
            .filter(|tok| source_tokens.iter().any(|src| tokens_match(tok, src)))
            .count()
    };

    let quote_tokens = extract_significant_tokens(quote);
    if !quote_tokens.is_empty() {
        let overlap = count_matches(&quote_tokens);
        let ratio = overlap as f32 / quote_tokens.len() as f32;
        if overlap >= 2 || (overlap >= 1 && ratio >= 0.25) {
            return true;
        }
    }

    let title_tokens = extract_significant_tokens(title);
    if !title_tokens.is_empty() {
        let overlap = count_matches(&title_tokens);
        let ratio = overlap as f32 / title_tokens.len() as f32;
        if overlap >= 2 || (overlap >= 1 && ratio >= 0.34) {
            return true;
        }
    }

    false
}

pub fn verify_extraction_internal(original_text: &str, draft_json: &str) -> Result<VerificationOutput, String> {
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
                verified.push(VerifiedRequirement {
                    title: item.title,
                    category: item.category,
                    status: RequirementStatus::Missing,
                    original_status,
                    quote: item.quote,
                    note: item.note,
                    quote_verified: span.is_some(),
                    span,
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
                        downgraded_by_guardrail: false,
                        guardrail_reason: None,
                    });
                } else {
                    let reason = if trimmed_quote.is_empty() {
                        Some("Unclear item had no verbatim source quote attached.".to_string())
                    } else {
                        Some("Attached quote could not be matched verbatim in the original message.".to_string())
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
                        downgraded_by_guardrail: false,
                        guardrail_reason: reason,
                    });
                }
            }
            RequirementStatus::Confirmed => {
                if let Some(span) = find_verbatim_utf16_span(original_text, trimmed_quote) {
                    verified.push(VerifiedRequirement {
                        title: item.title,
                        category: item.category,
                        status: RequirementStatus::Confirmed,
                        original_status,
                        quote: item.quote,
                        note: item.note,
                        quote_verified: true,
                        span: Some(span),
                        downgraded_by_guardrail: false,
                        guardrail_reason: None,
                    });
                } else {
                    let partial = is_partially_related(original_text, trimmed_quote, &item.title);
                    let (new_status, reason) = if trimmed_quote.is_empty() {
                        (
                            RequirementStatus::Missing,
                            "Marked Confirmed without a verbatim quote; downgraded to Missing by Rust guardrail.".to_string(),
                        )
                    } else if partial {
                        (
                            RequirementStatus::Unclear,
                            "Quote does not appear verbatim in the original message (partial word overlap only); downgraded from Confirmed to Unclear.".to_string(),
                        )
                    } else {
                        (
                            RequirementStatus::Missing,
                            "Quote does not appear in the original message; downgraded from Confirmed to Missing by Rust guardrail.".to_string(),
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
    while i > 0 && !chars[i - 1].ch.is_alphanumeric() && chars[i - 1].ch != '\'' && chars[i - 1].ch != '’' {
        if !chars[i - 1].ch.is_whitespace() {
            return None;
        }
        i -= 1;
    }
    if i == 0 {
        return None;
    }
    let end = i;
    while i > 0 && (chars[i - 1].ch.is_alphanumeric() || chars[i - 1].ch == '\'' || chars[i - 1].ch == '’') {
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

fn vague_prompt(normalized: &str) -> &'static str {
    match normalized {
        "modern" => "Ask what 'modern' means visually (e.g., reference sites, typography, spacing, or aesthetic).",
        "simple" => "Clarify which flows should stay minimal and what core steps cannot be removed.",
        "quickly" => "Request a concrete target launch date or turnaround milestone instead of 'quickly'.",
        "asap" => "Confirm the exact deadline date and whether a phased launch is acceptable.",
        "clean" => "Ask for 1–2 visual references illustrating what 'clean' means for layout density.",
        "nice" => "Ask what makes the experience feel 'nice' (visual polish, animations, or tone).",
        "fast" => "Define measurable speed expectations (page load target, API latency, or delivery timeline).",
        "soon" => "Establish a specific calendar date or sprint window instead of 'soon'.",
        "user-friendly" => "Clarify target user skill level and key usability or accessibility requirements.",
        "responsive" => "Confirm required breakpoints (mobile, tablet, desktop) and any mobile-first priorities.",
        "affordable" => "Confirm the explicit budget range or ceiling to align scope before building.",
        "professional" => "Ask what signals 'professional' in their industry (brand guidelines, tone, trust badges).",
        "etc." => "Ask the client to list every remaining item explicitly so hidden scope is not missed.",
        "like X" => "Ask which specific features or aesthetics from the reference should be copied vs. excluded.",
        _ => "Ask the client to define concrete, testable criteria for this phrase.",
    }
}

pub fn scan_vague_terms_internal(original_text: &str) -> VagueScanOutput {
    let chars = collect_char_info(original_text);
    let mut matches: Vec<VagueTermMatch> = Vec::new();
    let mut occupied_until_char_idx = 0usize;

    let patterns: &[(&str, &str)] = &[
        ("user-friendly", "user-friendly"),
        ("user friendly", "user-friendly"),
        ("professional", "professional"),
        ("affordable", "affordable"),
        ("responsive", "responsive"),
        ("quickly", "quickly"),
        ("modern", "modern"),
        ("simple", "simple"),
        ("clean", "clean"),
        ("asap", "asap"),
        ("nice", "nice"),
        ("fast", "fast"),
        ("soon", "soon"),
        ("etc.", "etc."),
        ("etc", "etc."),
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

        let mut matched_here = false;

        for (pat, canonical) in patterns {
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
                        span: [utf16_start, utf16_end],
                        prompt: vague_prompt(canonical).to_string(),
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

        // Detect "like X" comparisons while avoiding "I would like a..." / "I'd like to..."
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
                    // Trim trailing period from sentence end
                    while target_end > ws && chars[target_end - 1].ch == '.' {
                        target_end -= 1;
                    }

                    if target_end > ws {
                        let target_slice = &original_text[chars[ws].byte_start..chars[target_end - 1].byte_end];
                        let target_lower = target_slice.to_lowercase();
                        let prev_word = prev_word_lower(&chars, i);

                        let modal_prev = matches!(
                            prev_word.as_deref(),
                            Some("would" | "i'd" | "we'd" | "they'd" | "you'd" | "'d" | "will" | "may" | "might" | "could" | "to" | "don't" | "do")
                        );
                        let comparison_prev = matches!(
                            prev_word.as_deref(),
                            Some("look" | "looks" | "looking" | "feel" | "feels" | "feeling" | "something" | "anything" | "similar" | "just" | "site" | "sites" | "website" | "app" | "apps" | "page" | "pages" | "design" | "style" | "interface" | "ui" | "platform" | "tool" | "tools" | "dashboard" | "portal")
                        );
                        let starts_upper = chars[ws].ch.is_ascii_uppercase();
                        let non_infinitive = !matches!(
                            target_lower.as_str(),
                            "to" | "a" | "an" | "the" | "it" | "if" | "how" | "what" | "when" | "you" | "we" | "i"
                        );

                        if (!modal_prev && (starts_upper || comparison_prev || non_infinitive))
                            || (comparison_prev && !matches!(target_lower.as_str(), "to"))
                        {
                            // Include optional second TitleCase word (e.g. "like Google Docs", "like Blue Bottle"),
                            // but do not swallow all-caps keywords like "ASAP".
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
                                    && (chars[second_end].ch.is_alphanumeric() || chars[second_end].ch == '-')
                                {
                                    second_end += 1;
                                }
                                let second_slice = original_text[chars[ws2].byte_start..chars[second_end - 1].byte_end]
                                    .to_lowercase();
                                if second_end > ws2
                                    && !matches!(second_slice.as_str(), "asap" | "soon" | "quickly" | "fast")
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
                                span: [utf16_start, utf16_end],
                                prompt: vague_prompt("like X").to_string(),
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

#[wasm_bindgen]
pub fn verify_extraction(original_text: &str, draft_json: &str) -> String {
    match verify_extraction_internal(original_text, draft_json) {
        Ok(out) => serde_json::to_string(&out).unwrap_or_else(|e| {
            format!("{{\"error\":\"Serialization failed: {}\"}}", e)
        }),
        Err(err) => serde_json::json!({ "error": err }).to_string(),
    }
}

#[wasm_bindgen]
pub fn scan_vague_terms(original_text: &str) -> String {
    let out = scan_vague_terms_internal(original_text);
    serde_json::to_string(&out).unwrap_or_else(|e| {
        format!("{{\"error\":\"Serialization failed: {}\"}}", e)
    })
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

        let span0 = res.requirements[0].span.unwrap();
        let span1 = res.requirements[1].span.unwrap();
        assert_eq!(slice_utf16(source, span0), "booking calendar");
        assert_eq!(slice_utf16(source, span1), "Stripe checkout");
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

        let span = res.requirements[0].span.unwrap();
        assert_eq!(slice_utf16(source, span), "WE NEED   A   CONTACT FORM");
    }

    #[test]
    fn hallucinated_quote_auto_downgrade() {
        let source = "We want a landing page with a dashboard for tracking orders.";
        let draft = serde_json::json!({
            "requirements": [
                {
                    "title": "Order analytics dashboard",
                    "category": "Core Features",
                    "status": "Confirmed",
                    "quote": "dashboard with real-time export",
                    "note": "Partially inferred."
                },
                {
                    "title": "Two-factor authentication",
                    "category": "Security",
                    "status": "Confirmed",
                    "quote": "mandatory HIPAA biometric SSO login",
                    "note": "Completely assumed by AI."
                }
            ]
        })
        .to_string();

        let res = verify_extraction_internal(source, &draft).unwrap();
        assert_eq!(res.summary.confirmed_count, 0);
        assert_eq!(res.summary.downgraded_count, 2);

        // Partial word overlap ("dashboard") -> Unclear
        assert_eq!(res.requirements[0].status, RequirementStatus::Unclear);
        assert!(res.requirements[0].downgraded_by_guardrail);
        assert!(!res.requirements[0].quote_verified);
        assert!(res.requirements[0].guardrail_reason.is_some());

        // Zero overlap -> Missing
        assert_eq!(res.requirements[1].status, RequirementStatus::Missing);
        assert!(res.requirements[1].downgraded_by_guardrail);
        assert!(!res.requirements[1].quote_verified);
        assert!(res.requirements[1].guardrail_reason.is_some());
    }

    #[test]
    fn vague_term_span_detection() {
        let source = "I'd like a modern, clean, user-friendly site like Airbnb ASAP, plus breakfast menu, responsive layout, etc.";
        let out = scan_vague_terms_internal(source);

        let detected: Vec<&str> = out.terms.iter().map(|t| t.normalized_term.as_str()).collect();
        assert!(detected.contains(&"modern"));
        assert!(detected.contains(&"clean"));
        assert!(detected.contains(&"user-friendly"));
        assert!(detected.contains(&"like X"));
        assert!(detected.contains(&"asap"));
        assert!(detected.contains(&"responsive"));
        assert!(detected.contains(&"etc."));

        // Should NOT match "fast" inside "breakfast"
        assert!(!detected.contains(&"fast"));

        // Verify every span slices back accurately
        for item in &out.terms {
            assert_eq!(slice_utf16(source, item.span), item.term);
        }
    }
}
