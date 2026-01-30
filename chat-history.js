/**
 * 拉取会话（群聊/单聊）历史消息，供「总结群消息」使用
 * 需应用具备「获取群组中所有消息」权限（im:message:list_in_chat）
 */

const DEFAULT_PAGE_SIZE = 50;
const MAX_MESSAGES_FOR_SUMMARY = 80;

/**
 * 从消息 content JSON 中提取纯文本（text / post）
 * @param {object} msg - 飞书消息对象
 * @returns {string}
 */
function extractMessageText(msg) {
  const raw = msg.content;
  if (!raw || typeof raw !== 'string') return '';
  try {
    const content = JSON.parse(raw);
    if (content.text) return (content.text || '').trim();
    const post = content.zh_cn?.content || content.content;
    if (post && typeof post === 'string') return post.trim();
    if (Array.isArray(post)) {
      return post
        .map((p) => (p && typeof p === 'object' && p.text != null ? p.text : ''))
        .join(' ')
        .trim();
    }
    return '';
  } catch {
    return '';
  }
}

/**
 * 获取会话最近 N 条历史消息（不含当前触发消息）
 * @param {object} client - lark Client 实例
 * @param {string} chatId - 会话 ID（群或单聊）
 * @param {object} options - { pageSize, beforeMessageId }
 * @returns {Promise<Array<{ sender_id?: string, create_time?: string, text: string }>>
 */
export async function getChatMessageList(client, chatId, options = {}) {
  const pageSize = Math.min(options.pageSize || DEFAULT_PAGE_SIZE, 100);
  const beforeMessageId = options.beforeMessageId || '';

  if (!client || !chatId) {
    return [];
  }

  try {
    // im.v1.message.list: GET /open-apis/im/v1/messages
    // 参数: container_id_type=chat, container_id=chatId, page_size, page_token(可选), sort_type=ByCreateTimeDesc
    const payload = {
      params: {
        container_id_type: 'chat',
        container_id: chatId,
        page_size: pageSize,
        sort_type: 'ByCreateTimeDesc',
      },
    };
    if (beforeMessageId) {
      payload.params.page_token = beforeMessageId;
    }

    if (typeof client?.im?.message?.list !== 'function') {
      console.warn('[chat-history] client.im.message.list 不可用，请确认 SDK 支持并已开通「获取群组中所有消息」权限');
      return [];
    }

    const res = await client.im.message.list(payload);
    const code = res?.code ?? res?.data?.code;
    if (code !== 0 && code !== undefined) {
      console.warn('[chat-history] list 返回异常:', res?.msg ?? res?.data?.msg, code);
      return [];
    }

    const items = res?.data?.items || [];
    const out = [];
    for (const msg of items) {
      const text = extractMessageText(msg);
      if (!text) continue;
      out.push({
        sender_id: msg.sender_id || msg.sender?.id,
        create_time: msg.create_time,
        text,
      });
    }
    return out.slice(0, MAX_MESSAGES_FOR_SUMMARY);
  } catch (e) {
    console.error('[chat-history] getChatMessageList 异常:', e?.message || e);
    return [];
  }
}

/**
 * 将消息列表格式化为一段文本，供 LLM 总结
 * @param {Array<{ sender_id?: string, text: string }>} messages
 * @returns {string}
 */
export function formatMessagesForSummary(messages) {
  if (!messages || messages.length === 0) return '';
  return messages
    .map((m, i) => {
      const who = m.sender_id ? `[${String(m.sender_id).slice(-8)}]` : '';
      return `${i + 1}. ${who} ${m.text}`.trim();
    })
    .join('\n');
}
