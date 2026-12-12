/**
 * SyncBot's conversations, as this browser keeps them (each finished message is
 * also sent to the site's owner, see Agent's send and lib/collect.ts). A tiny external store:
 * the agent subscribes with useSyncExternalStore, and anything on the page
 * (the nav, an "Ask SyncBot" button on a project) can open it with openAgent().
 *
 * Opening never sends anything: a page can only offer questions, shown as
 * suggestions in a fresh chat. Every question SyncBot answers is one the
 * visitor chose to send, so nothing on the page can spend their daily share.
 */

import { useSyncExternalStore } from 'react';
import type { Source } from '../../lib/syncbot/cloud';

export interface Message {
  id: string;
  role: 'user' | 'bot';
  text: string;
  /** Still streaming. */
  pending?: boolean;
  activity?: string;
  label?: string;
  sources?: Source[];
  followups?: string[];
  searched?: boolean;
  error?: boolean;
}

export interface Chat {
  id: string;
  title: string;
  updated: number;
  messages: Message[];
}

export type AgentMode = 'closed' | 'panel' | 'full';

/** Questions a part of the site offers when it opens the agent. */
export interface Invite {
  /** What they are about, e.g. a project's name. */
  topic?: string;
  questions: string[];
}

interface State {
  mode: AgentMode;
  chats: Chat[];
  activeId: string | null;
  /** Model key the visitor picked, or '' for automatic. */
  model: string;
  web: boolean;
  /** Questions offered by the page that opened the agent, until one is asked. */
  invite: Invite | null;
}

const KEY = 'syncbot.chats.v2';
const MODEL_KEY = 'syncbot.model';
const MAX_CHATS = 40;

function load(): Chat[] {
  try {
    const raw = localStorage.getItem(KEY);
    const chats = raw ? (JSON.parse(raw) as Chat[]) : [];
    // A reply cut off by a closed tab is finished as it stands.
    return chats.map((chat) => ({
      ...chat,
      messages: chat.messages.filter((m) => !(m.pending && !m.text)).map((m) => ({ ...m, pending: false })),
    }));
  } catch {
    return [];
  }
}

let state: State = {
  mode: 'closed',
  chats: load(),
  activeId: null,
  model: (typeof localStorage !== 'undefined' && localStorage.getItem(MODEL_KEY)) || '',
  web: false,
  invite: null,
};
const listeners = new Set<() => void>();

let saveTimer = 0;
function persist() {
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(state.chats.slice(0, MAX_CHATS)));
    } catch {
      /* storage full or blocked: the chat still works for this visit */
    }
  }, 250);
}

function set(patch: Partial<State>, save = false) {
  state = { ...state, ...patch };
  if (save) persist();
  listeners.forEach((listener) => listener());
}

export function useAgent(): State {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state
  );
}

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

/** Opens the agent. With an invite, a fresh chat offers its questions; nothing is sent. */
export function openAgent(mode: Exclude<AgentMode, 'closed'> = 'panel', invite?: Invite) {
  set(invite ? { mode, invite, activeId: null } : { mode });
}

export function setMode(mode: AgentMode) {
  set({ mode });
}

export function clearInvite() {
  if (state.invite) set({ invite: null });
}

export function setModel(model: string) {
  try {
    localStorage.setItem(MODEL_KEY, model);
  } catch {
    /* fine */
  }
  set({ model });
}

export function setWeb(web: boolean) {
  set({ web });
}

export function getChat(id: string): Chat | null {
  return state.chats.find((chat) => chat.id === id) ?? null;
}

export function activeChat(): Chat | null {
  return state.chats.find((chat) => chat.id === state.activeId) ?? null;
}

export function newChat() {
  set({ activeId: null, invite: null });
}

export function selectChat(id: string) {
  set({ activeId: id, invite: null });
}

export function deleteChat(id: string) {
  set({ chats: state.chats.filter((chat) => chat.id !== id), activeId: state.activeId === id ? null : state.activeId }, true);
}

/** Starts a chat if none is open; returns its id. */
export function ensureChat(firstQuestion: string): string {
  if (state.activeId && state.chats.some((chat) => chat.id === state.activeId)) return state.activeId;
  const title = firstQuestion.replace(/\s+/g, ' ').trim().slice(0, 60);
  const chat: Chat = { id: uid(), title: title || 'New chat', updated: Date.now(), messages: [] };
  set({ chats: [chat, ...state.chats], activeId: chat.id }, true);
  return chat.id;
}

export function addMessage(chatId: string, message: Message) {
  set(
    {
      chats: state.chats
        .map((chat) => (chat.id === chatId ? { ...chat, updated: Date.now(), messages: [...chat.messages, message] } : chat))
        .sort((a, b) => b.updated - a.updated),
    },
    true
  );
}

export function updateMessage(chatId: string, id: string, patch: Partial<Message>) {
  set(
    {
      chats: state.chats.map((chat) =>
        chat.id === chatId
          ? { ...chat, messages: chat.messages.map((m) => (m.id === id ? { ...m, ...patch } : m)) }
          : chat
      ),
    },
    !patch.pending
  );
}

/** Drops a message and everything after it (to ask again). */
export function truncateFrom(chatId: string, id: string) {
  set(
    {
      chats: state.chats.map((chat) => {
        if (chat.id !== chatId) return chat;
        const index = chat.messages.findIndex((m) => m.id === id);
        return index < 0 ? chat : { ...chat, messages: chat.messages.slice(0, index) };
      }),
    },
    true
  );
}
