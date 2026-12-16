import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Button, Icon, MessageBar, MessageBarBody, Spinner, WorkspaceShell } from '../components/ui';
import { sendAiChatMessage } from '../services/api';
import type { ChatLanguage, ChatMessage, ChatSession } from '../types/media';
import { detectLanguage } from '../utils/format';
import { renderSafeMarkdown } from '../utils/markdown';

const SESSIONS_STORAGE_KEY = 'mbct-ai-sessions-v2';
const MAX_INPUT_CHARS = 4000;

function createSession(title = 'New Research Thread'): ChatSession {
  return {
    id: crypto.randomUUID(),
    title,
    updatedAt: Date.now(),
    messages: [],
  };
}

function loadSavedSessions(): ChatSession[] {
  try {
    const raw = localStorage.getItem(SESSIONS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ChatSession[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch {
    // Ignore unavailable or corrupted local storage.
  }
  return [createSession()];
}

function formatTime(timestamp: number): string {
  try {
    return new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

const STARTER_CARDS = [
  {
    tag: 'Taxonomy & ID',
    title: 'Dolphin Identification Cues',
    prompt: 'List key morphological traits to distinguish Indo-Pacific Bottlenose Dolphins in field photographs.',
  },
  {
    tag: 'Conservation',
    title: 'Sea Turtle Threat Assessment',
    prompt: 'Summarize primary anthropogenic threats to Olive Ridley sea turtles and actionable mitigation steps.',
  },
  {
    tag: 'Governance',
    title: 'Field Caption Standard',
    prompt: 'Provide a concise scientific caption template for documenting coral reef monitoring imagery.',
  },
  {
    tag: 'தமிழ் (Tamil)',
    title: 'பவளப்பாறை பாதுகாப்பு',
    prompt: 'பவளப்பாறை வெளுப்பதை (coral bleaching) தடுப்பதற்கான முக்கிய பாதுகாப்பு நடவடிக்கைகள் என்ன?',
  },
];

export function AIAssistantPage() {
  const [sessions, setSessions] = useState<ChatSession[]>(loadSavedSessions);
  const [activeSessionId, setActiveSessionId] = useState<string>(() => sessions[0]?.id ?? '');
  const [languageMode, setLanguageMode] = useState<ChatLanguage>('auto');
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [copiedId, setCopiedId] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) ?? sessions[0],
    [sessions, activeSessionId],
  );

  const messages = activeSession?.messages ?? [];

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    try {
      localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(sessions));
    } catch {
      // Storage unavailable; keep functioning in memory.
    }
  }, [sessions, loading]);

  const updateActiveSession = (updater: (session: ChatSession) => ChatSession) => {
    setSessions((prev) =>
      prev.map((session) => (session.id === activeSession.id ? updater(session) : session)),
    );
  };

  const sendMessage = async (messageText = input) => {
    const trimmed = messageText.trim();
    if (!trimmed || loading || trimmed.length > MAX_INPUT_CHARS) return;

    const userMsg: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content: trimmed,
      timestamp: Date.now(),
    };

    const nextTitle =
      activeSession.messages.length === 0
        ? trimmed.slice(0, 42) + (trimmed.length > 42 ? '…' : '')
        : activeSession.title;

    updateActiveSession((session) => ({
      ...session,
      title: nextTitle,
      updatedAt: Date.now(),
      messages: [...session.messages, userMsg],
    }));

    setInput('');
    setLoading(true);
    setError('');

    const resolvedLanguage: ChatLanguage = languageMode === 'auto' ? detectLanguage(trimmed) : languageMode;

    try {
      const assistantResponse = await sendAiChatMessage(trimmed, resolvedLanguage);
      const assistantMsg: ChatMessage = {
        id: crypto.randomUUID(),
        role: 'assistant',
        content: assistantResponse,
        timestamp: Date.now(),
      };
      updateActiveSession((session) => ({
        ...session,
        updatedAt: Date.now(),
        messages: [...session.messages, assistantMsg],
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to get a response. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const copyMessage = async (message: ChatMessage) => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopiedId(message.id);
      window.setTimeout(() => setCopiedId(''), 1600);
    } catch {
      setError('Could not copy this message.');
    }
  };

  const retryLastResponse = () => {
    const lastUserMessage = [...messages].reverse().find((message) => message.role === 'user');
    if (lastUserMessage) void sendMessage(lastUserMessage.content);
  };

  const exportConversation = () => {
    if (!messages.length) return;
    const text = [
      `# MBCT Research Session: ${activeSession.title}`,
      '',
      ...messages.map(
        (m) =>
          `## ${m.role === 'assistant' ? 'MBCT Intelligence Copilot' : 'Team Member'} (${formatTime(m.timestamp)})\n${m.content}`,
      ),
    ].join('\n\n');
    const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'mbct-research-brief.md';
    link.click();
    URL.revokeObjectURL(url);
  };

  const startNewChat = () => {
    const fresh = createSession();
    setSessions((prev) => [fresh, ...prev]);
    setActiveSessionId(fresh.id);
    setInput('');
    setError('');
  };

  const deleteSession = (sessionId: string) => {
    if (sessions.length <= 1) {
      const fresh = createSession();
      setSessions([fresh]);
      setActiveSessionId(fresh.id);
      return;
    }
    const remaining = sessions.filter((s) => s.id !== sessionId);
    setSessions(remaining);
    if (activeSession.id === sessionId) {
      setActiveSessionId(remaining[0].id);
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void sendMessage();
    }
  };

  return (
    <WorkspaceShell active="ai" breadcrumb="AI Research Copilot" flush>
      <main className="ai-main-shell">
        <div className="chat-workspace">
          <aside className="chat-sidebar" aria-label="Research sessions">
            <div className="chat-sidebar-top">
              <Button appearance="primary" className="new-chat-button" icon={<Icon name="plus" />} onClick={startNewChat}>
                New Research Thread
              </Button>
            </div>

            <div className="chat-history">
              <p className="chat-history-label">Research Sessions ({sessions.length})</p>
              <div className="session-list">
                {sessions.map((session) => {
                  const isActive = session.id === activeSession.id;
                  return (
                    <div key={session.id} className={isActive ? 'session-item active' : 'session-item'}>
                      <button
                        type="button"
                        className="session-select-btn"
                        onClick={() => {
                          setActiveSessionId(session.id);
                          setError('');
                        }}
                      >
                        <span className="session-title">{session.title}</span>
                        <small className="session-meta">
                          {session.messages.length} msg · {formatTime(session.updatedAt)}
                        </small>
                      </button>
                      <button
                        type="button"
                        className="session-delete-btn"
                        aria-label={`Delete ${session.title}`}
                        title="Delete session"
                        onClick={() => deleteSession(session.id)}
                      >
                        <Icon name="close" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="chat-capabilities">
              <p className="chat-history-label">Domain Guardrails</p>
              <ul>
                <li>Marine taxonomy &amp; ID cues</li>
                <li>IUCN &amp; habitat conservation</li>
                <li>Bilingual English / தமிழ்</li>
              </ul>
            </div>
          </aside>

          <section className="chat-panel" aria-label="MBCT Intelligence Copilot">
            <header className="chat-panel-header">
              <div className="chat-header-left">
                <div className="chat-agent-avatar" aria-hidden="true">
                  <Icon name="sparkle" />
                </div>
                <div className="chat-header-meta">
                  <div className="copilot-title-row">
                    <h1>Marine Intelligence Copilot</h1>
                    <span className="copilot-model-pill">ENTERPRISE AI</span>
                  </div>
                  <p>
                    <span className="status-dot" /> Active · Science-grounded marine biodiversity assistant
                  </p>
                </div>
              </div>

              <div className="chat-header-controls">
                <div className="lang-segmented" role="group" aria-label="Response language preference">
                  {(
                    [
                      { id: 'auto', label: 'Auto' },
                      { id: 'english', label: 'EN' },
                      { id: 'tamil', label: 'தமிழ்' },
                    ] as const
                  ).map((lang) => (
                    <button
                      type="button"
                      key={lang.id}
                      className={languageMode === lang.id ? 'active' : ''}
                      aria-pressed={languageMode === lang.id}
                      onClick={() => setLanguageMode(lang.id)}
                    >
                      {lang.label}
                    </button>
                  ))}
                </div>

                <Button
                  appearance="secondary"
                  size="small"
                  disabled={messages.length === 0}
                  onClick={exportConversation}
                >
                  Export Brief
                </Button>
              </div>
            </header>

            <div className="messages-list">
              {messages.length === 0 && !loading && (
                <div className="copilot-welcome-canvas">
                  <div className="welcome-emblem" aria-hidden="true">
                    <Icon name="sparkle" />
                  </div>
                  <h2>MBCT Marine Intelligence Copilot</h2>
                  <p>
                    Ask technical questions on marine species identification, habitat monitoring protocols, or
                    conservation strategy in English or Tamil.
                  </p>
                  <div className="welcome-badges">
                    <span>Taxonomy &amp; Morphology</span>
                    <span>Conservation Policy</span>
                    <span>English &amp; தமிழ் Support</span>
                  </div>
                  <div className="starter-grid">
                    {STARTER_CARDS.map((card) => (
                      <button
                        type="button"
                        className="starter-card"
                        key={card.title}
                        onClick={() => void sendMessage(card.prompt)}
                      >
                        <span className="starter-tag">{card.tag}</span>
                        <strong>{card.title}</strong>
                        <p>{card.prompt}</p>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {messages.map((msg) => (
                <div key={msg.id} className={`message ${msg.role}`}>
                  {msg.role === 'assistant' && (
                    <div className="message-avatar" aria-hidden="true">
                      <Icon name="sparkle" />
                    </div>
                  )}
                  <div className="message-column">
                    <div className="message-meta-row">
                      <span className="message-author">
                        {msg.role === 'assistant' ? 'MBCT Copilot' : 'Team Member'}
                      </span>
                      <span className="message-time">{formatTime(msg.timestamp)}</span>
                    </div>
                    <div className="message-bubble">
                      {msg.role === 'assistant' ? (
                        renderSafeMarkdown(msg.content)
                      ) : (
                        <div className="message-content">{msg.content}</div>
                      )}
                    </div>
                    <div className="message-actions">
                      <button type="button" onClick={() => void copyMessage(msg)}>
                        {copiedId === msg.id ? 'Copied ✓' : 'Copy'}
                      </button>
                      {msg.role === 'assistant' && messages.length > 0 && !loading && (
                        <button type="button" onClick={retryLastResponse}>
                          Regenerate
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}

              {loading && (
                <div className="message assistant">
                  <div className="message-avatar" aria-hidden="true">
                    <Icon name="sparkle" />
                  </div>
                  <div className="message-column">
                    <div className="message-meta-row">
                      <span className="message-author">MBCT Copilot</span>
                    </div>
                    <div className="message-bubble thinking-bubble">
                      <span className="typing-dots" aria-hidden="true">
                        <span />
                        <span />
                        <span />
                      </span>
                      <span>Synthesizing marine research brief…</span>
                    </div>
                  </div>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            <div className="chat-composer-wrap">
              {error && (
                <MessageBar intent="error">
                  <MessageBarBody>{error}</MessageBarBody>
                </MessageBar>
              )}
              <div className="chat-composer-card">
                <textarea
                  value={input}
                  placeholder="Ask a marine species, habitat, or conservation research question (English or தமிழ்)…"
                  disabled={loading}
                  rows={2}
                  maxLength={MAX_INPUT_CHARS}
                  onChange={(event) => setInput(event.target.value)}
                  onKeyDown={handleKeyDown}
                  aria-label="Message"
                />
                <div className="composer-toolbar">
                  <div className="composer-hints">
                    <span className="char-counter">
                      {input.length} / {MAX_INPUT_CHARS}
                    </span>
                    <span className="hint-sep">·</span>
                    <span>Enter to send, Shift+Enter for new line</span>
                  </div>
                  <button
                    className="chat-send-button"
                    type="button"
                    aria-label="Send message"
                    title="Send message"
                    disabled={loading || !input.trim()}
                    onClick={() => void sendMessage()}
                  >
                    {loading ? <Spinner size="tiny" /> : <Icon name="send" />}
                    <span>Send</span>
                  </button>
                </div>
              </div>
              <p className="chat-disclaimer">
                MBCT Internal AI Studio · Verify critical taxonomic or conservation citations before external publication.
              </p>
            </div>
          </section>
        </div>
      </main>
    </WorkspaceShell>
  );
}
