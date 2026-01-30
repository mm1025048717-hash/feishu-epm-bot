/**
 * 从飞书消息中下载用户发送的文件，并提取文本（PDF / PPT / PPTX / DOCX）
 * 使用 im.messageResource.get 获取用户发送的资源文件
 */

import fs from 'fs';
import path from 'path';
import { Readable } from 'stream';

/**
 * 将可读流转为 Buffer
 * @param {Readable} stream
 * @returns {Promise<Buffer>}
 */
function streamToBuffer(stream) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    stream.on('data', (chunk) => chunks.push(chunk));
    stream.on('end', () => resolve(Buffer.concat(chunks)));
    stream.on('error', reject);
  });
}

/**
 * 通过飞书 API 获取消息中的文件流（用户发送的文件）
 * @param {object} client - lark Client
 * @param {string} messageId - 消息 ID
 * @param {string} fileKey - 文件 file_key（来自消息 content）
 * @param {string} type - 资源类型，如 'file'
 * @returns {Promise<{ buffer: Buffer, contentType?: string }>}
 */
export async function getMessageFile(client, messageId, fileKey, type = 'file') {
  const res = await client.im.messageResource.get({
    path: { message_id: messageId, file_key: fileKey },
    params: { type },
  });
  const stream = res.getReadableStream();
  const buffer = await streamToBuffer(stream);
  const contentType = res.headers?.['content-type'] || res.headers?.['Content-Type'];
  return { buffer, contentType };
}

/**
 * 从 Buffer 提取文本：支持 PDF；PPT/PPTX/DOC/DOCX 需安装 officeparser 后启用
 * @param {Buffer} buffer
 * @param {string} [filename] - 可选，用于判断类型，如 a.pdf
 * @returns {Promise<string>}
 */
export async function extractTextFromBuffer(buffer, filename = '') {
  const ext = path.extname(filename).toLowerCase() || guessExt(buffer);
  try {
    if (ext === '.pdf') {
      const pdfParse = (await import('pdf-parse')).default;
      const data = await pdfParse(buffer);
      return (data?.text || '').trim() || '[PDF 未解析出文字]';
    }
    if (ext === '.pptx' || ext === '.ppt' || ext === '.docx' || ext === '.doc') {
      try {
        const officeParser = await import('officeparser');
        const fn = officeParser.parseOfficeAsync ?? officeParser.default?.parseOfficeAsync ?? officeParser.parseOffice;
        const text = typeof fn === 'function' ? await Promise.resolve(fn(buffer)) : '';
        return (String(text || '').trim()) || `[${ext} 未解析出文字]`;
      } catch (_) {
        return `[${ext} 解析失败，请把内容复制成文字发给我]`;
      }
    }
  } catch (e) {
    return `[解析失败: ${e?.message || String(e)}]`;
  }
  return '[暂不支持该文件类型，当前支持 PDF、PPT/PPTX、DOC/DOCX]';
}

function guessExt(buffer) {
  if (buffer[0] === 0x25 && buffer[1] === 0x50 && buffer[2] === 0x44 && buffer[3] === 0x46) return '.pdf';
  if (buffer[0] === 0x50 && buffer[1] === 0x4b) return '.pptx';
  return '';
}
