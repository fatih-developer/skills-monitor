import * as vscode from 'vscode';
import * as path from 'path';
import { GroupedSkillsTreeProvider, SkillItem } from './skillsTreeProvider';
import { SecurityAnalysisProvider } from './securityTreeProvider';
import { SkillDetailPanel } from './skillDetailPanel';
import { analyzeSkillSecurity } from './securityAnalyzer';
import { Skill, loadSkillsFromDirectory } from './skillModel';

export function activate(context: vscode.ExtensionContext) {
  // ─── Providers ──────────────────────────────────────────────────────────────
  const treeProvider = new GroupedSkillsTreeProvider(context);
  const securityProvider = new SecurityAnalysisProvider();

  vscode.window.registerTreeDataProvider('skillsMonitorTree', treeProvider);
  vscode.window.registerTreeDataProvider('skillsMonitorAnalysis', securityProvider);

  // ─── Initial setup check ────────────────────────────────────────────────────
  const config = vscode.workspace.getConfiguration('skillsMonitor');
  const initialPath = config.get<string>('skillsPath') ?? '';
  if (!initialPath) {
    vscode.window
      .showInformationMessage(
        '👋 Skills Monitor: Please set your skills directory to get started.',
        'Set Path'
      )
      .then((action) => {
        if (action === 'Set Path') {
          vscode.commands.executeCommand('skillsMonitor.setSkillsPath');
        }
      });
  }

  // ─── Commands ───────────────────────────────────────────────────────────────

  // Refresh
  context.subscriptions.push(
    vscode.commands.registerCommand('skillsMonitor.refresh', () => {
      treeProvider.refresh();
      vscode.window.showInformationMessage('Skills Monitor refreshed.');
    })
  );

  // Set skills path
  context.subscriptions.push(
    vscode.commands.registerCommand('skillsMonitor.setSkillsPath', async () => {
      const result = await vscode.window.showOpenDialog({
        canSelectFiles: false,
        canSelectFolders: true,
        canSelectMany: false,
        title: 'Select your Skills directory',
      });

      if (result && result[0]) {
        const selectedPath = result[0].fsPath;
        await vscode.workspace
          .getConfiguration('skillsMonitor')
          .update('skillsPath', selectedPath, vscode.ConfigurationTarget.Global);
        treeProvider.refresh();
        vscode.window.showInformationMessage(
          `✅ Skills path set to: ${selectedPath}`
        );
      }
    })
  );

  // Search
  context.subscriptions.push(
    vscode.commands.registerCommand('skillsMonitor.search', async () => {
      const query = await vscode.window.showInputBox({
        placeHolder: 'Search skills by name or description...',
        prompt: 'Filter Skills',
      });

      if (query !== undefined) {
        treeProvider.filter(query);
      }
    })
  );

  // Open skill file in editor
  context.subscriptions.push(
    vscode.commands.registerCommand('skillsMonitor.openSkill', async (item: SkillItem | Skill) => {
      const skill = item instanceof SkillItem ? item.skill : item;
      const doc = await vscode.workspace.openTextDocument(skill.skillFilePath);
      await vscode.window.showTextDocument(doc, vscode.ViewColumn.One);
    })
  );

  // Show skill detail webview
  context.subscriptions.push(
    vscode.commands.registerCommand('skillsMonitor.showDetail', (item: SkillItem | Skill) => {
      const skill = item instanceof SkillItem ? item.skill : item;
      SkillDetailPanel.createOrShow(context.extensionUri, skill);
    })
  );

  // Copy skill path
  context.subscriptions.push(
    vscode.commands.registerCommand('skillsMonitor.copySkillPath', (item: SkillItem | Skill) => {
      const skill = item instanceof SkillItem ? item.skill : item;
      vscode.env.clipboard.writeText(skill.folderPath);
      vscode.window.showInformationMessage(`📋 Copied: ${skill.folderPath}`);
    })
  );

  // Analyze single skill
  context.subscriptions.push(
    vscode.commands.registerCommand('skillsMonitor.analyzeSkill', async (item: SkillItem | Skill) => {
      const skill = item instanceof SkillItem ? item.skill : item;

      await vscode.window.withProgress(
        {
          location: vscode.ProgressLocation.Notification,
          title: `Analyzing "${skill.name}"...`,
          cancellable: false,
        },
        async () => {
          const report = await analyzeSkillSecurity(skill);
          securityProvider.addReport(skill, report);

          // Refresh detail panel if open
          SkillDetailPanel.createOrShow(context.extensionUri, skill, report);

          const icon = report.score >= 80 ? '✅' : report.score >= 60 ? '⚠️' : '🔴';
          vscode.window.showInformationMessage(
            `${icon} "${skill.name}" — Score: ${report.score}/100. ${report.findings.length} finding(s).`
          );
        }
      );
    })
  );

  // Analyze all skills
  context.subscriptions.push(
    vscode.commands.registerCommand('skillsMonitor.analyzeAll', async () => {
      const cfg = vscode.workspace.getConfiguration('skillsMonitor');
      const skillsPath = cfg.get<string>('skillsPath') ?? '';

      if (!skillsPath) {
        vscode.window.showWarningMessage('No skills path configured. Please set one first.');
        return;
      }

      const skills = await loadSkillsFromDirectory(skillsPath);
      if (skills.length === 0) {
        vscode.window.showWarningMessage('No skills found in the configured path.');
        return;
      }

      securityProvider.clear();

      await vscode.window.withProgress(
        {
          location: vscode.ProgressLocation.Notification,
          title: 'Analyzing all skills...',
          cancellable: false,
        },
        async (progress) => {
          let done = 0;
          let criticalCount = 0;
          for (const skill of skills) {
            progress.report({
              message: `[${done + 1}/${skills.length}] ${skill.name}`,
              increment: (1 / skills.length) * 100,
            });
            const report = await analyzeSkillSecurity(skill);
            securityProvider.addReport(skill, report);
            if (report.score < 60) {
                criticalCount++;
            }
            done++;
          }

          vscode.window.showInformationMessage(
            `✅ Analyzed ${skills.length} skill(s). ${criticalCount > 0 ? `⚠️ ${criticalCount} skill(s) need attention.` : 'All look good!'}`
          );
        }
      );
    })
  );

  // Watch for config changes
  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration('skillsMonitor')) {
        treeProvider.refresh();
      }
    })
  );
}

export function deactivate() {}
