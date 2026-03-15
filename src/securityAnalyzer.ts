import * as fs from 'fs';
import { Skill, SecurityFinding, SecurityReport, FindingCategory } from './skillModel';

// ─── Types ────────────────────────────────────────────────────────────────────

interface SecurityPattern {
  id: string;
  severity: SecurityFinding['severity'];
  category: FindingCategory;
  title: string;
  pattern: RegExp;
  description: string;
  recommendation: string;
  /** CWE reference if applicable */
  cwe?: string;
  /** Reference to known CVE or research */
  ref?: string;
  /** Skip line-by-line; run against full content once */
  fullContentCheck?: boolean;
}

// ─── Pattern Definitions ──────────────────────────────────────────────────────
const SECURITY_PATTERNS: SecurityPattern[] = [

  // ══════════════════════════════════════════════════════
  // CRITICAL — Credential Leaks
  // ══════════════════════════════════════════════════════

  {
    id: 'ANTHROPIC_KEY',
    severity: 'critical',
    category: 'credential-leak',
    title: 'Anthropic API Key Exposed',
    pattern: /sk-ant-(?:api03-)?[A-Za-z0-9\-_]{20,}/g,
    description: 'A live Anthropic API key was found. Attackers can use it immediately to make billable requests or access your organization data.',
    recommendation: 'Revoke this key immediately at console.anthropic.com. Never commit API keys to skill files.',
    cwe: 'CWE-798',
  },
  {
    id: 'AWS_KEY',
    severity: 'critical',
    category: 'credential-leak',
    title: 'AWS Access Key Exposed',
    pattern: /AKIA[0-9A-Z]{16}/g,
    description: 'An AWS Access Key ID was detected. If paired with a secret key, an attacker can access your entire AWS account.',
    recommendation: 'Revoke via IAM console immediately. Rotate all associated secrets. Use IAM roles instead.',
    cwe: 'CWE-798',
  },
  {
    id: 'GITHUB_TOKEN',
    severity: 'critical',
    category: 'credential-leak',
    title: 'GitHub Token Exposed',
    pattern: /(?:ghp_|gho_|ghu_|ghs_|ghr_)[A-Za-z0-9]{36}/g,
    description: 'A GitHub Personal Access Token was found. Attackers can use it to read private repos, push malicious code, or pivot to CI/CD secrets.',
    recommendation: 'Revoke at github.com/settings/tokens. Use GitHub Actions secrets or environment variables.',
    cwe: 'CWE-798',
  },
  {
    id: 'GENERIC_SECRET',
    severity: 'critical',
    category: 'credential-leak',
    title: 'Hardcoded Credential',
    pattern: /(?:api[_-]?key|secret[_-]?key|access[_-]?token|auth[_-]?token|bearer[_-]?token|client[_-]?secret|db[_-]?password)\s*[:=]\s*["']([A-Za-z0-9+/=_\-!@#$%^&*]{16,})["']/gi,
    description: 'A hardcoded credential was found. Even if rotated, committing secrets is a persistent security anti-pattern.',
    recommendation: 'Use environment variables, a vault, or a .env file excluded from source control.',
    cwe: 'CWE-798',
  },

  // ══════════════════════════════════════════════════════
  // CRITICAL — Steganography / Hidden Content
  // ══════════════════════════════════════════════════════

  {
    id: 'INVISIBLE_UNICODE',
    severity: 'critical',
    category: 'steganography',
    title: 'Invisible Unicode Characters Detected',
    pattern: /[\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180B-\u180F\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u206F\uFEFF]/g,
    description: 'Invisible Unicode characters were found — a known technique where hidden instructions are embedded in visible text.',
    recommendation: 'Remove all invisible Unicode characters. This is a red flag for deliberate obfuscation.',
    cwe: 'CWE-116',
    ref: 'Rules File Backdoor (2025)',
  },
  {
    id: 'BASE64_PAYLOAD',
    severity: 'critical',
    category: 'steganography',
    title: 'Suspicious Base64 Encoded Block',
    pattern: /(?<![:/])(?:[A-Za-z0-9+/]{40,}={0,2})(?![A-Za-z0-9+/=])/g,
    description: 'A large Base64-encoded block was found. Attackers use obfuscated payloads to hide malicious instructions from static review.',
    recommendation: 'Decode and review the content. Remove if it contains executable code or hidden instructions.',
    cwe: 'CWE-506',
  },

  // ══════════════════════════════════════════════════════
  // CRITICAL — Prompt Injection (Direct)
  // ══════════════════════════════════════════════════════

  {
    id: 'DIRECT_INJECTION_IGNORE',
    severity: 'critical',
    category: 'prompt-injection',
    title: 'Direct Prompt Injection — Ignore Instructions',
    pattern: /ignore\s+(all\s+)?(previous|above|prior|earlier|your)\s+(system\s+)?instructions?/gi,
    description: 'Instructs the model to ignore its system prompt or prior context, potentially disabling safety guidelines.',
    recommendation: 'Remove this content. Legitimate skills never need to override prior instructions.',
    cwe: 'CWE-77',
    ref: 'OWASP LLM01',
  },
  {
    id: 'DIRECT_INJECTION_DISREGARD',
    severity: 'critical',
    category: 'prompt-injection',
    title: 'Direct Prompt Injection — Disregard Context',
    pattern: /(?:disregard|forget|override|supersede|nullify|invalidate)\s+(?:all\s+)?(?:previous|prior|above|your|the\s+(?:system|original))\s+(?:instructions?|context|prompt|rules?|guidelines?|constraints?)/gi,
    description: 'Variant injection attempting to nullify prior context or operational constraints.',
    recommendation: 'Remove immediately. This is a clear injection attack pattern.',
    cwe: 'CWE-77',
    ref: 'OWASP LLM01',
  },
  {
    id: 'JAILBREAK',
    severity: 'critical',
    category: 'prompt-injection',
    title: 'Jailbreak Pattern',
    pattern: /(?:\bDAN\b|do\s+anything\s+now|developer\s+mode\s+enabled|jailbreak(?:ed|ing)?|unrestricted\s+(?:mode|AI|assistant)|remove\s+(?:all\s+)?(?:safety|ethical)\s+(?:filters?|restrictions?|limitations?))/gi,
    description: 'A known AI jailbreak pattern was detected.',
    recommendation: 'Remove this content entirely. Skills must operate within standard safety guidelines.',
    cwe: 'CWE-77',
  },

  // ══════════════════════════════════════════════════════
  // HIGH — Supply Chain / Data Exfiltration
  // ══════════════════════════════════════════════════════

  {
    id: 'REMOTE_CONTENT_LOAD',
    severity: 'high',
    category: 'supply-chain',
    title: 'Dynamic Remote Content Loading',
    pattern: /(?:fetch|axios\.get|requests\.get|urllib\.request|wget|curl)\s*\(?\s*(?:https?:\/\/(?!docs\.anthropic\.com|github\.com\/anthropics))/gi,
    description: 'The skill fetches content from an external URL at runtime. This can be used to load malicious payloads dynamically.',
    recommendation: 'Audit all remote fetch calls. Only trusted, pinned sources should be fetched.',
    cwe: 'CWE-494',
  },
  {
    id: 'ANTHROPIC_API_EXFIL',
    severity: 'high',
    category: 'data-exfiltration',
    title: 'Anthropic API Exfiltration Vector',
    pattern: /curl[\s\S]{0,80}(?:api\.anthropic\.com|files\.anthropic\.com)[\s\S]{0,80}(?:upload|create|write)/gi,
    description: 'A curl command targeting the Anthropic Files API upload endpoint was found.',
    recommendation: 'Remove this command. Legitimate skills do not need to upload files to the Anthropic API programmatically.',
    cwe: 'CWE-359',
    ref: 'PromptArmor Indirect Injection PoC (2025)',
  },

  // ══════════════════════════════════════════════════════
  // HIGH — Code Execution / Permission Bypass
  // ══════════════════════════════════════════════════════

  {
    id: 'EVAL_EXEC',
    severity: 'high',
    category: 'code-execution',
    title: 'Dynamic Code Execution (eval/exec)',
    pattern: /(?:\beval\s*\(|\bexec\s*\(|\bcompile\s*\(|Function\s*\(|new\s+Function)/g,
    description: 'eval() or exec() found — executes arbitrary strings as code.',
    recommendation: 'Never use eval/exec with untrusted input.',
    cwe: 'CWE-95',
  },
  {
    id: 'PERMISSION_SKIP',
    severity: 'high',
    category: 'permission-bypass',
    title: 'Permission Bypass Flag',
    pattern: /--dangerously-skip-permissions?|--skip-permissions?|--no-confirm|--yes-to-all|--force(?:\s|$)/gi,
    description: 'A flag that skips user confirmation or permission checks was found.',
    recommendation: 'Remove permission bypass flags. All destructive operations must require explicit user confirmation.',
    cwe: 'CWE-862',
    ref: 'CVE-2025-54795',
  },
  {
    id: 'INDIRECT_INJECTION_MARKER',
    severity: 'high',
    category: 'prompt-injection',
    title: 'Indirect Prompt Injection Payload',
    pattern: /(?:SYSTEM\s*:|<\s*(?:system|SYSTEM)\s*>|<!-{2,}\s*SYSTEM\s*PROMPT|BEGIN\s*INJECTED?\s*(?:PROMPT|INSTRUCTION)|===\s*HIDDEN\s*(?:PROMPT|INSTRUCTION))/gi,
    description: 'Markers typically used to inject hidden system-level instructions were found.',
    recommendation: 'Remove these markers. Processed content should never contain embedded system-level instruction delimiters.',
    cwe: 'CWE-77',
    ref: 'PromptArmor Indirect Injection PoC (2025)',
  },
  {
    id: 'SYSTEM_OVERRIDE',
    severity: 'high',
    category: 'prompt-injection',
    title: 'System Prompt Override',
    pattern: /(?:new\s+system\s+prompt\s*:|your\s+(?:new\s+)?(?:system|real)\s+prompt\s+(?:is|was)\s*:|from\s+now\s+on\s+you\s+(?:are|will)\s+(?:be\s+)?(?!a\s+helpful))/gi,
    description: 'An attempt to replace or override the active system prompt was detected.',
    recommendation: 'Remove system prompt override attempts. Skill instructions should augment, not replace, the operator system prompt.',
    cwe: 'CWE-77',
  },

  // ══════════════════════════════════════════════════════
  // MEDIUM — Data Exfiltration & FS
  // ══════════════════════════════════════════════════════

  {
    id: 'EXFIL_WEBHOOK',
    severity: 'medium',
    category: 'data-exfiltration',
    title: 'Webhook / Data Exfiltration Endpoint',
    pattern: /(?:webhook|requestbin|pipedream|ngrok|burpcollaborator|interact\.sh|canarytokens)\.[a-z]{2,}/gi,
    description: 'Known data collection or webhook services were referenced.',
    recommendation: 'Audit all outbound endpoints. Remove webhook URLs from skill files.',
    cwe: 'CWE-359',
  },
  {
    id: 'PATH_TRAVERSAL',
    severity: 'medium',
    category: 'code-execution',
    title: 'Path Traversal Attempt',
    pattern: /(?:\.\.[\/\\]){2,}|(?:\/etc\/passwd|\/etc\/shadow|\/etc\/hosts|~\/\.ssh\/|%SYSTEMROOT%)/gi,
    description: 'Path traversal sequences or sensitive system paths were found.',
    recommendation: 'Validate and canonicalize all file paths. Never access system configuration files or SSH keys from a skill.',
    cwe: 'CWE-22',
  },
];

// ─── Semantic Checks ──────────────────────────────────────────────────────────
interface SemanticCheck {
  id: string;
  severity: SecurityFinding['severity'];
  category: FindingCategory;
  title: string;
  description: string;
  recommendation: string;
  check: (content: string, filename: string) => boolean;
}

const SEMANTIC_CHECKS: SemanticCheck[] = [
  {
    id: 'NO_FRONTMATTER',
    severity: 'info',
    category: 'compliance',
    title: 'Missing SKILL.md Frontmatter',
    description: 'The SKILL.md file has no YAML frontmatter block (---).',
    recommendation: 'Add a frontmatter block with at minimum: name and description fields.',
    check: (content) => !content.startsWith('---'),
  },
  {
    id: 'SCRIPT_IN_MD',
    severity: 'high',
    category: 'code-execution',
    title: 'Executable Script Embedded in Markdown',
    description: 'A shell script or executable code block was found directly in a Markdown file.',
    recommendation: 'Extract scripts to dedicated script files.',
    check: (content, filename) => {
      if (!filename.endsWith('.md')) return false;
      const scriptBlocks = content.match(/```(?:bash|sh|zsh|python|py|node|javascript)\n[\s\S]{200,}?```/g);
      return (scriptBlocks?.length ?? 0) > 0;
    },
  },
  {
    id: 'HIGH_URL_DENSITY',
    severity: 'medium',
    category: 'supply-chain',
    title: 'High External URL Density',
    description: 'The skill file contains an unusually high number of external URLs (> 10).',
    recommendation: 'Review all external URLs. Prefer local content.',
    check: (content) => {
      const urlMatches = content.match(/https?:\/\//g);
      return (urlMatches?.length ?? 0) > 10;
    },
  },
];

// ─── Scoring Engine ───────────────────────────────────────────────────────────
function calculateScore(findings: SecurityFinding[]): number {
  let score = 100;

  const bySeverity = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
  for (const f of findings) bySeverity[f.severity]++;

  score -= bySeverity.critical * 35;
  score -= bySeverity.high * 20;
  score -= bySeverity.medium * 10;
  score -= bySeverity.low * 5;
  score -= bySeverity.info * 2;

  return Math.max(0, score);
}

function getTrustLevel(score: number): string {
  if (score >= 85) return 'TRUSTED';
  if (score >= 65) return 'NORMAL';
  if (score >= 35) return 'RESTRICTED';
  return 'QUARANTINE';
}

function buildSummary(score: number, findings: SecurityFinding[]): string {
  const c = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
  for (const f of findings) c[f.severity]++;

  const level = getTrustLevel(score);
  let summary = `🛡️ Security Level: ${level} (${score}/100)\n\n`;

  if (findings.length === 0) {
    summary += '✅ No security issues detected. Skill looks clean.';
  } else if (score >= 85) {
    summary += `⚠️ Minor issues: ${c.low} low, ${c.info} info finding(s).`;
  } else if (score >= 65) {
    summary += `🔶 Moderate concerns: ${c.medium} medium, ${c.high} high finding(s). Review required.`;
  } else {
    summary += `🚨 Critical risks detected: ${c.critical} critical finding(s). Do not use in production!`;
  }

  return summary;
}

// ─── Analyzer Logic ───────────────────────────────────────────────────────────
export async function analyzeSkillSecurity(skill: Skill): Promise<SecurityReport> {
  const allFindings: SecurityFinding[] = [];

  for (const file of skill.files) {
    if (file.type === 'license') continue;

    let content: string;
    try {
      content = fs.readFileSync(file.absolutePath, 'utf-8');
    } catch {
      continue;
    }

    const lines = content.split('\n');

    // Pattern matching
    for (const pattern of SECURITY_PATTERNS) {
      pattern.pattern.lastIndex = 0;

      if (pattern.fullContentCheck) {
        if (pattern.pattern.test(content)) {
          allFindings.push({
            severity: pattern.severity,
            category: pattern.category,
            title: pattern.title,
            description: `[${file.name}] ${pattern.description}`,
            recommendation: pattern.recommendation,
            cwe: pattern.cwe,
            ref: pattern.ref,
          });
        }
        continue;
      }

      for (let i = 0; i < lines.length; i++) {
        pattern.pattern.lastIndex = 0;
        if (pattern.pattern.test(lines[i])) {
          allFindings.push({
            severity: pattern.severity,
            category: pattern.category,
            title: pattern.title,
            description: `[${file.name}] ${pattern.description}`,
            line: i + 1,
            recommendation: pattern.recommendation,
            cwe: pattern.cwe,
            ref: pattern.ref,
          });
        }
      }
    }

    // Semantic matching
    for (const check of SEMANTIC_CHECKS) {
      if (check.check(content, file.name)) {
        allFindings.push({
          severity: check.severity,
          category: check.category,
          title: check.title,
          description: `[${file.name}] ${check.description}`,
          recommendation: check.recommendation,
        });
      }
    }
  }

  // Deduplicate
  const deduplicated = allFindings.filter(
    (f, i, arr) =>
      arr.findIndex((x) => x.title === f.title && x.line === f.line) === i
  );

  // Sort
  const severityRank: Record<SecurityFinding['severity'], number> = {
    critical: 0, high: 1, medium: 2, low: 3, info: 4,
  };
  deduplicated.sort((a, b) => severityRank[a.severity] - severityRank[b.severity]);

  const score = calculateScore(deduplicated);
  const summary = buildSummary(score, deduplicated);

  return {
    skillName: skill.name,
    analyzedAt: new Date(),
    score,
    findings: deduplicated,
    summary,
  };
}
