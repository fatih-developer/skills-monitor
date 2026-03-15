import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';

export interface SkillMeta {
  name: string;
  description: string;
  license?: string;
}

export interface SkillFile {
  name: string;
  relativePath: string;
  absolutePath: string;
  size: number;
  type: 'SKILL.md' | 'supplementary' | 'script' | 'license';
}

export interface Skill {
  id: string;
  name: string;
  folderPath: string;
  skillFilePath: string;
  meta: SkillMeta;
  files: SkillFile[];
  category: 'global' | 'workspace' | 'custom' | 'unknown';
  fileSize: number;
  lastModified: Date;
}

export type FindingCategory =
  | 'credential-leak'      // Hardcoded secrets, tokens, keys
  | 'prompt-injection'     // Direct & indirect injection, jailbreak
  | 'supply-chain'         // Remote content loading, dependency confusion
  | 'data-exfiltration'    // Sending data to external endpoints
  | 'code-execution'       // Shell, eval, subprocess
  | 'memory-poisoning'     // Agent memory / context manipulation
  | 'permission-bypass'    // Skipping confirmations, privilege escalation
  | 'steganography'        // Hidden content, invisible chars, encoding tricks
  | 'code-quality'         // Debug, TODOs, deprecated refs
  | 'compliance';          // License, metadata

export interface SecurityFinding {
  severity: 'critical' | 'high' | 'medium' | 'low' | 'info';
  /** Functional category of the finding */
  category?: FindingCategory;
  title: string;
  description: string;
  line?: number;
  recommendation: string;
  /** CWE identifier e.g. "CWE-798" */
  cwe?: string;
  /** CVE or research reference */
  ref?: string;
}

export interface SecurityReport {
  skillName: string;
  analyzedAt: Date;
  score: number; // 0-100, higher = safer
  findings: SecurityFinding[];
  summary: string;
}

export function parseSkillMeta(content: string): SkillMeta {
  const frontmatterMatch = content.match(/^---\n([\s\S]*?)\n---/);
  if (!frontmatterMatch) {
    return { name: 'Unknown', description: 'No metadata found' };
  }

  const frontmatter = frontmatterMatch[1];
  const nameMatch = frontmatter.match(/^name:\s*(.+)$/m);
  const descMatch = frontmatter.match(/^description:\s*(.+)$/m);
  const licenseMatch = frontmatter.match(/^license:\s*(.+)$/m);

  return {
    name: nameMatch?.[1]?.trim() ?? 'Unknown',
    description: descMatch?.[1]?.trim() ?? '',
    license: licenseMatch?.[1]?.trim(),
  };
}

export function getFileType(filename: string): SkillFile['type'] {
  const lower = filename.toLowerCase();
  if (lower === 'skill.md') return 'SKILL.md';
  if (lower.includes('license')) return 'license';
  if (lower.endsWith('.py') || lower.endsWith('.js') || lower.endsWith('.sh') || lower.endsWith('.ts')) return 'script';
  return 'supplementary';
}

export function detectCategory(folderPath: string): Skill['category'] {
  const normalized = folderPath.replace(/\\/g, '/').toLowerCase();
  const homedir = os.homedir().replace(/\\/g, '/').toLowerCase();

  if (normalized.includes('/.agents/skills') || normalized.includes('/.claude/skills')) {
    if (normalized.startsWith(homedir)) return 'global';
    return 'workspace';
  }
  
  // Fallbacks just in case
  if (normalized.includes('/public')) return 'global';
  return 'custom';
}

export async function collectFiles(dir: string): Promise<SkillFile[]> {
  const files: SkillFile[] = [];

  async function walk(currentDir: string) {
    try {
      const entries = await fs.promises.readdir(currentDir, { withFileTypes: true });
      for (const entry of entries) {
        const fullPath = path.join(currentDir, entry.name);
        if (entry.isDirectory()) {
          await walk(fullPath);
        } else {
          const stat = await fs.promises.stat(fullPath);
          files.push({
            name: entry.name,
            relativePath: path.relative(dir, fullPath),
            absolutePath: fullPath,
            size: stat.size,
            type: getFileType(entry.name),
          });
        }
      }
    } catch {
      // skip unreadable dirs
    }
  }

  await walk(dir);
  return files;
}

export async function loadSkillsFromDirectory(rootPath: string): Promise<Skill[]> {
  const skills: Skill[] = [];

  try {
    const rootStat = await fs.promises.stat(rootPath);
    if (!rootStat.isDirectory()) {
      return skills;
    }
  } catch {
    return skills; // Not found or inaccessible
  }

  async function scanDir(dir: string) {
    try {
      const entries = await fs.promises.readdir(dir, { withFileTypes: true });

      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        const folderPath = path.join(dir, entry.name);
        const skillFilePath = path.join(folderPath, 'SKILL.md');

        let hasSkillMd = false;
        try {
          const stat = await fs.promises.stat(skillFilePath);
          hasSkillMd = stat.isFile();
        } catch {
          // SKILL.md doesn't exist or is inaccessible
        }

        if (hasSkillMd) {
          try {
            const content = await fs.promises.readFile(skillFilePath, 'utf-8');
            const meta = parseSkillMeta(content);
            const files = await collectFiles(folderPath);
            const stat = await fs.promises.stat(skillFilePath);
            const totalSize = files.reduce((acc, f) => acc + f.size, 0);

            skills.push({
              id: `${entry.name}-${folderPath}`,
              name: meta.name !== 'Unknown' ? meta.name : entry.name,
              folderPath,
              skillFilePath,
              meta,
              files,
              category: detectCategory(folderPath),
              fileSize: totalSize,
              lastModified: stat.mtime,
            });
          } catch {
            // skip parse errors
          }
        } else {
          // Recurse into subdirectories to find nested skills
          await scanDir(folderPath);
        }
      }
    } catch {
      // skip unreadable
    }
  }

  await scanDir(rootPath);
  return skills;
}
