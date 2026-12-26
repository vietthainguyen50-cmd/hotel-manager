import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bot, MessageCircle, Send, Sparkles, X } from 'lucide-react';
import api from '../services/api';

const QUICK_REPLIES = [
  'Phòng nào giá rẻ nhất?',
  'Có phòng cho 4 người không?',
  'Giờ nhận và trả phòng?',
];

const INITIAL_MESSAGES = [
  {
    id: 'welcome',
    role: 'model',
    content:
      'Xin chào! Tôi là trợ lý ảo của Aurora Hotel. Tôi có thể giúp bạn tra cứu hạng phòng, giá phòng, số phòng trống và thông tin nhận/trả phòng. Bạn cần hỗ trợ gì hôm nay?',
  },
];

const INLINE_TOKEN_RE = /(\[[^\]\n]+\]\([^)\s]+\)|\*\*[^*]+\*\*|\*(?!\s)[^*]+\*(?!\*))/g;

function isSafeInternalPath(href) {
  if (typeof href !== 'string') return false;
  const trimmed = href.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/\\')) {
    return false;
  }
  if (/\s/.test(trimmed)) return false;
  for (let i = 0; i < trimmed.length; i += 1) {
    if (trimmed.charCodeAt(i) <= 31) return false;
  }
  return trimmed.startsWith('/rooms/') || trimmed.startsWith('/');
}

function renderInlineFormatting(text, { allowLinks = false, onLinkClick } = {}) {
  const tokens = String(text || '').split(INLINE_TOKEN_RE);
  return tokens.map((token, idx) => {
    if (allowLinks) {
      const linkMatch = token.match(/^\[([^\]\n]+)\]\(([^)\s]+)\)$/);
      if (linkMatch) {
        const [, label, href] = linkMatch;
        if (isSafeInternalPath(href)) {
          return (
            <Link
              key={idx}
              to={href.trim()}
              onClick={onLinkClick}
              className="mx-0.5 inline-flex items-center rounded-full border border-[#0194F3]/35 bg-[#ECF8FF] px-2.5 py-0.5 text-xs font-semibold text-[#007CE8] transition hover:border-[#0194F3] hover:bg-[#0194F3] hover:text-white"
            >
              {label}
            </Link>
          );
        }
        return label;
      }
    }
    if (token.startsWith('**') && token.endsWith('**') && token.length > 4) {
      return (
        <strong key={idx} className="font-semibold">
          {renderInlineFormatting(token.slice(2, -2), { allowLinks, onLinkClick })}
        </strong>
      );
    }
    if (
      token.startsWith('*') &&
      token.endsWith('*') &&
      token.length > 2 &&
      !token.startsWith('* ')
    ) {
      return (
        <em key={idx} className="italic">
          {renderInlineFormatting(token.slice(1, -1), { allowLinks, onLinkClick })}
        </em>
      );
    }
    return token;
  });
}

function FormattedMessage({ content, allowLinks = false, onLinkClick }) {
  const lines = String(content || '').split('\n');
  return (
    <div className="space-y-1.5 break-words leading-relaxed">
      {lines.map((line, index) => {
        const trimmed = line.trim();
        if (!trimmed) {
          return <div key={index} className="h-1" aria-hidden="true" />;
        }
        if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
          return (
            <div key={index} className="flex items-start gap-1.5 pl-1">
              <span aria-hidden="true" className="mt-0.5 text-current/75">
                •
              </span>
              <span className="min-w-0 flex-1">
                {renderInlineFormatting(trimmed.slice(2), { allowLinks, onLinkClick })}
              </span>
            </div>
          );
        }
        return (
          <p key={index}>
            {renderInlineFormatting(trimmed, { allowLinks, onLinkClick })}
          </p>
        );
      })}
    </div>
  );
}

export default function ChatWidget() {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState(INITIAL_MESSAGES);
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);

  const panelId = useId();
  const titleId = useId();
  const inputId = useId();

  const toggleBtnRef = useRef(null);
  const inputRef = useRef(null);
  const messagesEndRef = useRef(null);
  const isMountedRef = useRef(true);
  const msgCounterRef = useRef(0);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return undefined;

    const rafId = requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    return () => cancelAnimationFrame(rafId);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    messagesEndRef.current?.scrollIntoView({
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
    });
  }, [messages, isSending, isOpen]);

  const handleClose = () => {
    setIsOpen(false);
    requestAnimationFrame(() => {
      toggleBtnRef.current?.focus();
    });
  };

  const handlePanelKeyDown = (event) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      handleClose();
    }
  };

  const sendMessage = async (rawText) => {
    const text = String(rawText || '').trim();
    if (!text || isSending) return;

    if (text.length > 1000) {
      msgCounterRef.current += 1;
      setMessages((prev) => [
        ...prev,
        {
          id: `error-${msgCounterRef.current}`,
          role: 'model',
          content: 'Tin nhắn quá dài (tối đa 1.000 ký tự). Vui lòng rút gọn câu hỏi của bạn nhé.',
        },
      ]);
      return;
    }

    const historyPayload = messages
      .slice(1)
      .slice(-6)
      .map((item) => ({
        role: item.role,
        content: item.content,
      }));

    msgCounterRef.current += 1;
    const userMessage = {
      id: `user-${msgCounterRef.current}`,
      role: 'user',
      content: text,
    };

    setMessages((prev) => [...prev, userMessage]);
    setInput('');
    setIsSending(true);

    try {
      const response = await api.post('/chat', {
        message: text,
        history: historyPayload,
      });

      const replyText =
        typeof response?.data?.reply === 'string' && response.data.reply.trim()
          ? response.data.reply.trim()
          : 'Xin lỗi, tôi chưa nhận được phản hồi phù hợp. Bạn vui lòng hỏi lại nhé.';

      if (!isMountedRef.current) return;

      msgCounterRef.current += 1;
      setMessages((prev) => [
        ...prev,
        {
          id: `model-${msgCounterRef.current}`,
          role: 'model',
          content: replyText,
        },
      ]);
    } catch (error) {
      if (!isMountedRef.current) return;

      const serverMsg = error?.response?.data?.message;
      const isRateLimited = error?.response?.status === 429;
      const fallbackMsg = isRateLimited
        ? 'Bạn đang gửi tin nhắn quá nhanh. Vui lòng chờ vài phút rồi thử lại nhé.'
        : 'Xin lỗi, hiện không thể kết nối đến trợ lý tư vấn. Vui lòng thử lại sau ít phút.';
      msgCounterRef.current += 1;
      setMessages((prev) => [
        ...prev,
        {
          id: `error-${msgCounterRef.current}`,
          role: 'model',
          content: serverMsg || fallbackMsg,
        },
      ]);
    } finally {
      if (isMountedRef.current) {
        setIsSending(false);
        requestAnimationFrame(() => {
          inputRef.current?.focus();
        });
      }
    }
  };

  const handleFormSubmit = (event) => {
    event.preventDefault();
    sendMessage(input);
  };

  const handleInputKeyDown = (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      if (event.nativeEvent?.isComposing || event.keyCode === 229) {
        return;
      }
      event.currentTarget.form?.requestSubmit();
    }
  };

  const canSubmit = !isSending && input.trim().length > 0;

  return (
    <>
      {isOpen && (
        <aside
          id={panelId}
          aria-labelledby={titleId}
          onKeyDown={handlePanelKeyDown}
          className="chat-panel-enter fixed right-4 bottom-24 z-50 flex h-[500px] max-h-[calc(100dvh-7.5rem)] w-[360px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-[#E5E7EB] bg-white shadow-2xl sm:right-6"
        >
          {/* Header */}
          <div className="flex shrink-0 items-center justify-between gap-3 bg-[#0194F3] px-4 py-3.5 text-white">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/15">
                <Bot className="h-5 w-5" aria-hidden="true" />
                <span
                  className="absolute right-0 bottom-0 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-[#0194F3]"
                  aria-hidden="true"
                />
              </div>
              <div className="min-w-0">
                <h2 id={titleId} className="truncate text-sm font-bold leading-tight">
                  Trợ lý Aurora Hotel
                </h2>
                <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-white/90">
                  <span
                    className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-300"
                    aria-hidden="true"
                  />
                  <span>Đang trực tuyến • Tư vấn phòng 24/7</span>
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleClose}
              aria-label="Đóng khung trò chuyện"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white/90 transition hover:bg-white/15 hover:text-white"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          {/* Messages area */}
          <div
            aria-live="polite"
            aria-relevant="additions"
            className="flex-1 space-y-3 overflow-y-auto overscroll-contain bg-[#F7F9FA] px-3.5 py-4"
          >
            {messages.map((msg, index) => {
              const isUser = msg.role === 'user';
              return (
                <div key={msg.id}>
                  <div
                    className={`flex items-end gap-2 ${
                      isUser ? 'justify-end' : 'justify-start'
                    }`}
                  >
                    {!isUser && (
                      <span
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#ECF8FF] text-[#0194F3] ring-1 ring-[#0194F3]/20"
                        aria-hidden="true"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                      </span>
                    )}

                    <div
                      className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-[13px] shadow-xs ${
                        isUser
                          ? 'rounded-br-sm bg-[#0194F3] text-white'
                          : 'rounded-bl-sm border border-[#E5E7EB]/80 bg-[#EEF2F6] text-[#03121A]'
                      }`}
                    >
                      <FormattedMessage
                        content={msg.content}
                        allowLinks={!isUser}
                        onLinkClick={() => setIsOpen(false)}
                      />
                    </div>
                  </div>

                  {/* Quick Replies right at the start of the conversation */}
                  {index === 0 && (
                    <div className="mt-3 pl-9">
                      <p className="mb-1.5 text-[11px] font-medium text-[#687176]">
                        Gợi ý câu hỏi nhanh:
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {QUICK_REPLIES.map((question) => (
                          <button
                            key={question}
                            type="button"
                            disabled={isSending}
                            onClick={() => sendMessage(question)}
                            className="rounded-full border border-[#0194F3]/35 bg-[#ECF8FF] px-3 py-1.5 text-left text-xs font-medium text-[#007CE8] transition hover:border-[#0194F3] hover:bg-[#0194F3] hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {question}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}

            {isSending && (
              <div className="flex items-end justify-start gap-2" role="status">
                <span
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#ECF8FF] text-[#0194F3] ring-1 ring-[#0194F3]/20"
                  aria-hidden="true"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                </span>
                <div className="inline-flex items-center gap-2 rounded-2xl rounded-bl-sm border border-[#E5E7EB]/80 bg-[#EEF2F6] px-3.5 py-2.5 text-[13px] text-[#687176]">
                  <span className="inline-flex items-center gap-1" aria-hidden="true">
                    <span className="chat-typing-dot h-1.5 w-1.5 rounded-full bg-[#0194F3]" />
                    <span className="chat-typing-dot h-1.5 w-1.5 rounded-full bg-[#0194F3]" />
                    <span className="chat-typing-dot h-1.5 w-1.5 rounded-full bg-[#0194F3]" />
                  </span>
                  <span>Đang trả lời...</span>
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Input bar */}
          <form
            onSubmit={handleFormSubmit}
            className="flex shrink-0 items-center gap-2 border-t border-[#E5E7EB] bg-white p-3"
          >
            <label htmlFor={inputId} className="visually-hidden">
              Nhập câu hỏi cho Trợ lý Aurora Hotel
            </label>
            <input
              id={inputId}
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleInputKeyDown}
              placeholder="Hỏi về giá phòng, phòng trống..."
              maxLength={1000}
              autoComplete="off"
              className="min-h-[42px] flex-1 rounded-xl border border-[#E5E7EB] bg-[#F7F9FA] px-3.5 py-2 text-sm text-[#03121A] placeholder:text-[#687176] transition focus:border-[#0194F3] focus:bg-white"
            />
            <button
              type="submit"
              disabled={!canSubmit}
              aria-label="Gửi tin nhắn"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0194F3] text-white transition hover:bg-[#007CE8] disabled:cursor-not-allowed disabled:bg-[#CBD5E1] disabled:text-white/90"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>
        </aside>
      )}

      <button
        ref={toggleBtnRef}
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-controls={isOpen ? panelId : undefined}
        aria-label={isOpen ? 'Đóng trợ lý Aurora Hotel' : 'Mở trợ lý Aurora Hotel'}
        className="fixed bottom-6 right-6 z-50 flex h-[62px] w-[62px] items-center justify-center rounded-full bg-[#0194F3] text-white shadow-lg shadow-[#0194F3]/35 transition-all duration-200 hover:bg-[#007CE8] hover:shadow-xl motion-safe:hover:scale-105 motion-safe:active:scale-95"
      >
        {isOpen ? (
          <X className="h-[26px] w-[26px]" aria-hidden="true" />
        ) : (
          <MessageCircle className="h-[26px] w-[26px]" aria-hidden="true" />
        )}
      </button>
    </>
  );
}
