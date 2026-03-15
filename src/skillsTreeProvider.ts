import * as vscode from 'vscode';
import * as path from 'path';
import * as os from 'os';
import { Skill, loadSkillsFromDirectory } from './skillModel';

export type SkillTreeItem = SkillCategoryItem | SkillItem;

// ─── Category Node ────────────────────────────────────────────────────────────

export class SkillCategoryItem extends vscode.TreeItem {
  constructor(
    public readonly label: string,
    public readonly category: Skill['category'],
    public readonly skills: Skill[]
  ) {
    super(label, vscode.TreeItemCollapsibleState.Expanded);
    this.tooltip = `${skills.length} skill(s)`;
    this.description = `${skills.length} skills`;
    this.contextValue = 'category';
    this.iconPath = new vscode.ThemeIcon(categoryIcon(category));
  }
}

// ─── Skill Node ───────────────────────────────────────────────────────────────

export class SkillItem extends vscode.TreeItem {
  constructor(
    public readonly skill: Skill,
    public readonly showSize: boolean
  ) {
    super(skill.name, vscode.TreeItemCollapsibleState.None);

    const sizeLabel = showSize ? ` · ${formatBytes(skill.fileSize)}` : '';
    this.description = `${skill.files.length} file(s)${sizeLabel}`;
    this.tooltip = new vscode.MarkdownString(
      `**${skill.name}**\n\n${skill.meta.description}\n\n*Path:* \`${skill.folderPath}\``
    );
    this.contextValue = 'skill';
    this.iconPath = new vscode.ThemeIcon('symbol-module');

    this.command = {
      command: 'skillsMonitor.showDetail',
      title: 'Show Skill Detail',
      arguments: [this.skill],
    };
  }
}

// ─── Tree Data Provider ───────────────────────────────────────────────────────

export class SkillsTreeProvider implements vscode.TreeDataProvider<SkillTreeItem> {
  private _onDidChangeTreeData = new vscode.EventEmitter<SkillTreeItem | undefined | null | void>();
  readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

  private allSkills: Skill[] = [];
  private filteredSkills: Skill[] | null = null;

  constructor(private context: vscode.ExtensionContext) {}

  refresh(): void {
    this.filteredSkills = null;
    this._onDidChangeTreeData.fire();
  }

  filter(query: string): void {
    if (!query.trim()) {
      this.filteredSkills = null;
    } else {
      const q = query.toLowerCase();
      this.filteredSkills = this.allSkills.filter(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          s.meta.description.toLowerCase().includes(q)
      );
    }
    this._onDidChangeTreeData.fire();
  }

  getSkills(): Skill[] {
    return this.allSkills;
  }

  getTreeItem(element: SkillTreeItem): vscode.TreeItem {
    return element;
  }

  async getChildren(element?: SkillTreeItem): Promise<SkillTreeItem[]> {
    if (element) return []; // Skills are leaf nodes

    const config = vscode.workspace.getConfiguration('skillsMonitor');
    const customPath = config.get<string>('skillsPath') ?? '';
    const showSize = config.get<boolean>('showFileSize') ?? true;

    const pathsToScan = new Set<string>();

    if (customPath) {
      pathsToScan.add(customPath);
    }

    const homedir = os.homedir();
    pathsToScan.add(path.join(homedir, '.agents', 'skills'));
    pathsToScan.add(path.join(homedir, '.claude', 'skills'));

    const workspaceFolders = vscode.workspace.workspaceFolders;
    if (workspaceFolders) {
      for (const folder of workspaceFolders) {
        pathsToScan.add(path.join(folder.uri.fsPath, '.agents', 'skills'));
        pathsToScan.add(path.join(folder.uri.fsPath, '.claude', 'skills'));
      }
    }

    let loadedSkills: Skill[] = [];
    for (const p of pathsToScan) {
      const skillsFromPath = await loadSkillsFromDirectory(p);
      loadedSkills = loadedSkills.concat(skillsFromPath);
    }

    // Deduplicate skills by ID
    const uniqueSkillsMap = new Map<string, Skill>();
    for (const skill of loadedSkills) {
      uniqueSkillsMap.set(skill.id, skill);
    }
    this.allSkills = Array.from(uniqueSkillsMap.values());

    const source = this.filteredSkills ?? this.allSkills;

    if (source.length === 0) {
      return [];
    }

    // Group by category
    const categoryMap = new Map<Skill['category'], Skill[]>();
    for (const skill of source) {
      const arr = categoryMap.get(skill.category) ?? [];
      arr.push(skill);
      categoryMap.set(skill.category, arr);
    }

    const items: SkillTreeItem[] = [];

    const categoryOrder: Skill['category'][] = ['global', 'workspace', 'custom', 'unknown'];
    for (const cat of categoryOrder) {
      const skills = categoryMap.get(cat);
      if (!skills || skills.length === 0) continue;

      const label = categoryLabel(cat);
      items.push(new SkillCategoryItem(label, cat, skills));
    }

    return items;
  }

  // Called by VS Code to get children of a category
  async getChildrenOf(category: SkillCategoryItem): Promise<SkillItem[]> {
    const config = vscode.workspace.getConfiguration('skillsMonitor');
    const showSize = config.get<boolean>('showFileSize') ?? true;
    return category.skills.map((s) => new SkillItem(s, showSize));
  }
}

// ─── Grouped Tree Provider (with categories as parents) ──────────────────────

export class GroupedSkillsTreeProvider implements vscode.TreeDataProvider<SkillTreeItem> {
  private _onDidChangeTreeData = new vscode.EventEmitter<SkillTreeItem | undefined | null | void>();
  readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

  private allSkills: Skill[] = [];
  private filteredSkills: Skill[] | null = null;
  private categories: SkillCategoryItem[] = [];

  constructor(private context: vscode.ExtensionContext) {}

  refresh(): void {
    this.filteredSkills = null;
    this._onDidChangeTreeData.fire();
  }

  filter(query: string): void {
    if (!query.trim()) {
      this.filteredSkills = null;
    } else {
      const q = query.toLowerCase();
      this.filteredSkills = this.allSkills.filter(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          s.meta.description.toLowerCase().includes(q)
      );
    }
    this._onDidChangeTreeData.fire();
  }

  getAllSkills(): Skill[] {
    return this.allSkills;
  }

  getTreeItem(element: SkillTreeItem): vscode.TreeItem {
    return element;
  }

  async getChildren(element?: SkillTreeItem): Promise<SkillTreeItem[]> {
    const config = vscode.workspace.getConfiguration('skillsMonitor');
    const customPath = config.get<string>('skillsPath') ?? '';
    const showSize = config.get<boolean>('showFileSize') ?? true;

    if (!element) {
      // Root: return categories
      const pathsToScan = new Set<string>();

      if (customPath) {
        pathsToScan.add(customPath);
      }

      const homedir = os.homedir();
      pathsToScan.add(path.join(homedir, '.agents', 'skills'));
      pathsToScan.add(path.join(homedir, '.claude', 'skills'));

      const workspaceFolders = vscode.workspace.workspaceFolders;
      if (workspaceFolders) {
        for (const folder of workspaceFolders) {
          pathsToScan.add(path.join(folder.uri.fsPath, '.agents', 'skills'));
          pathsToScan.add(path.join(folder.uri.fsPath, '.claude', 'skills'));
        }
      }

      let loadedSkills: Skill[] = [];
      for (const p of pathsToScan) {
        const skillsFromPath = await loadSkillsFromDirectory(p);
        loadedSkills = loadedSkills.concat(skillsFromPath);
      }

      const uniqueSkillsMap = new Map<string, Skill>();
      for (const skill of loadedSkills) {
        uniqueSkillsMap.set(skill.id, skill);
      }
      this.allSkills = Array.from(uniqueSkillsMap.values());

      const source = this.filteredSkills ?? this.allSkills;

      const categoryMap = new Map<Skill['category'], Skill[]>();
      for (const skill of source) {
        const arr = categoryMap.get(skill.category) ?? [];
        arr.push(skill);
        categoryMap.set(skill.category, arr);
      }

      this.categories = [];
      const categoryOrder: Skill['category'][] = ['global', 'workspace', 'custom', 'unknown'];
      for (const cat of categoryOrder) {
        const skills = categoryMap.get(cat);
        if (!skills || skills.length === 0) continue;
        const item = new SkillCategoryItem(categoryLabel(cat), cat, skills);
        this.categories.push(item);
      }

      return this.categories;
    }

    if (element instanceof SkillCategoryItem) {
      return element.skills.map((s) => new SkillItem(s, showSize));
    }

    return [];
  }
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function categoryIcon(category: Skill['category']): string {
  switch (category) {
    case 'global': return 'globe';
    case 'workspace': return 'briefcase';
    case 'custom': return 'folder-library';
    default: return 'folder';
  }
}

function categoryLabel(category: Skill['category']): string {
  switch (category) {
    case 'global': return '🌐 Global Skills';
    case 'workspace': return '💼 Workspace Skills';
    case 'custom': return '📁 Custom Skills';
    default: return '📁 Unknown';
  }
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
}
