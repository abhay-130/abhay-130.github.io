import React, { useState, useRef, useEffect } from 'react';

interface Message {
  role: 'user' | 'assistant';
  text: string;
}

const WORKER_URL = "https://abhay-portfolio-chat.abhaykishor130.workers.dev";

const QUICK_QUESTIONS = [
  "What services do you offer?",
  "Tell me about your architecture & tech skills",
  "How can I contact Abhay?",
];

const Chatbot: React.FC = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [messages, setMessages] = useState<Message[]>([
    {
      role: 'assistant',
      text: "Hi! I'm AbhaY's AI assistant. Ask me anything about his architecture work, UI/UX & web projects, or how to get in touch.",
    },
  ]);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isOpen]);

  const sendMessage = async (textToSend: string) => {
    const trimmed = textToSend.trim();
    if (!trimmed || isLoading) return;

    const updatedMessages: Message[] = [...messages, { role: 'user', text: trimmed }];
    setMessages(updatedMessages);
    setInput("");
    setIsLoading(true);

    try {
      const response = await fetch(WORKER_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: updatedMessages.slice(-8).map(({ role, text }) => ({ role, text })),
        }),
      });

      if (!response.ok) {
        throw new Error(`Request failed with status ${response.status}`);
      }

      const data = await response.json();
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', text: data.reply || "Something went wrong. Please try again." },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', text: "Couldn't connect right now. You can email abhaykishor130@gmail.com directly!" },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    sendMessage(input);
  };

  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col items-end">
      {/* Chat Window */}
      {isOpen && (
        <div className="mb-3 w-[340px] sm:w-[380px] rounded-[2rem] bg-white/95 dark:bg-gray-900/95 backdrop-blur-xl border border-black/10 dark:border-white/10 shadow-2xl overflow-hidden flex flex-col">
          {/* Header */}
          <div className="px-5 py-4 bg-gray-50 dark:bg-white/5 border-b border-black/5 dark:border-white/10 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
              <div>
                <h4 className="text-sm font-black tracking-tight text-light-text dark:text-dark-text">
                  AbhaY AI Assistant
                </h4>
                <p className="text-[10px] font-mono uppercase tracking-wider text-light-text-muted dark:text-dark-text-muted">
                  Ask about projects &amp; services
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              aria-label="Close chat"
              className="w-8 h-8 rounded-full flex items-center justify-center text-light-text-muted dark:text-dark-text-muted hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
            >
              ✕
            </button>
          </div>

          {/* Messages */}
          <div className="p-4 h-72 overflow-y-auto space-y-3 text-xs sm:text-sm">
            {messages.map((msg, idx) => (
              <div
                key={idx}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[82%] px-3.5 py-2.5 rounded-2xl leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-theme-red text-white rounded-br-sm font-medium'
                      : 'bg-gray-100 dark:bg-white/10 text-light-text dark:text-dark-text rounded-bl-sm'
                  }`}
                >
                  {msg.text}
                </div>
              </div>
            ))}

            {isLoading && (
              <div className="flex justify-start">
                <div className="px-3.5 py-2.5 rounded-2xl rounded-bl-sm bg-gray-100 dark:bg-white/10 text-light-text-muted dark:text-dark-text-muted text-xs font-mono">
                  Thinking...
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Quick Prompts (shown before first user question) */}
          {messages.length === 1 && (
            <div className="px-4 pb-2 flex flex-wrap gap-1.5">
              {QUICK_QUESTIONS.map((q, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => sendMessage(q)}
                  className="text-[11px] px-2.5 py-1 rounded-full bg-theme-red/10 text-theme-red hover:bg-theme-red hover:text-white font-semibold transition-colors"
                >
                  {q}
                </button>
              ))}
            </div>
          )}

          {/* Input Bar */}
          <form
            onSubmit={handleSubmit}
            className="p-3 border-t border-black/5 dark:border-white/10 flex items-center gap-2 bg-gray-50/60 dark:bg-black/20"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask a question..."
              className="flex-1 px-3.5 py-2 bg-white dark:bg-dark-bg rounded-full border border-black/10 dark:border-white/10 focus:border-theme-red outline-none text-xs"
            />
            <button
              type="submit"
              disabled={isLoading || !input.trim()}
              className="px-4 py-2 rounded-full bg-black dark:bg-white text-white dark:text-black hover:bg-theme-red dark:hover:bg-theme-red dark:hover:text-white font-bold text-xs uppercase tracking-wider transition-colors disabled:opacity-40"
            >
              Send
            </button>
          </form>
        </div>
      )}

      {/* Floating Toggle Pill */}
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        aria-expanded={isOpen}
        aria-label={isOpen ? 'Close AI assistant' : 'Open AI assistant'}
        className="flex items-center gap-2.5 px-4 py-3 rounded-full bg-black/85 dark:bg-white/90 backdrop-blur-md border border-black/10 dark:border-white/20 text-white dark:text-black hover:bg-theme-red dark:hover:bg-theme-red dark:hover:text-white shadow-xl hover:shadow-2xl transition-all duration-300 font-extrabold text-xs uppercase tracking-wider"
      >
        <span className="w-2 h-2 rounded-full bg-theme-red animate-ping" />
        <span>{isOpen ? 'Close AI' : 'Ask AbhaY AI'}</span>
      </button>
    </div>
  );
};

export default Chatbot;