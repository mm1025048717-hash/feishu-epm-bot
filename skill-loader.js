import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * 加载 EPM+FP&A 技能内容（SKILL.md + reference.md）作为 LLM 系统提示
 * @param {string} skillDir - 技能目录，默认使用 Cursor 个人技能路径
 * @returns {string} 合并后的技能文本
 */
export function loadSkillContent(skillDir) {
  const baseDir = skillDir || path.join(
    process.env.USERPROFILE || process.env.HOME || '',
    '.cursor',
    'skills',
    'epm-fpa-deduction-system'
  );

  const parts = [];
  const skillMd = path.join(baseDir, 'SKILL.md');
  const refMd = path.join(baseDir, 'reference.md');

  if (fs.existsSync(skillMd)) {
    parts.push(fs.readFileSync(skillMd, 'utf8'));
  }
  if (fs.existsSync(refMd)) {
    parts.push('---\n# 详细参考 (reference)\n---\n' + fs.readFileSync(refMd, 'utf8'));
  }

  if (parts.length === 0) {
    throw new Error(`未找到技能文件，请确认目录存在且包含 SKILL.md: ${baseDir}`);
  }

  return parts.join('\n\n');
}
