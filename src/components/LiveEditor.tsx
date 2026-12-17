import { useEffect, useImperativeHandle, useRef, type Ref } from 'react';
import { joinSegment } from '../lib/dictation/text';

/**
 * Zone de texte de la dictée en direct.
 * - Les mots provisoires s'affichent en gris à l'endroit du curseur.
 * - Le texte définitif s'insère au même endroit, avec espaces et majuscules.
 * - Tu peux toucher, effacer ou corriger le texte pendant que le micro tourne :
 *   la suite s'écrit là où se trouve ton curseur.
 */

export interface LiveEditorHandle {
  setInterim(text: string): void;
  commit(text: string, continuation: boolean): void;
  getText(): string;
  clear(): void;
}

type Op = { kind: 'interim'; text: string } | { kind: 'commit'; text: string; continuation: boolean };

function serialize(root: Node): string {
  let out = '';
  const walk = (node: Node) => {
    if (node instanceof HTMLElement && node.dataset.interim !== undefined) return;
    if (node.nodeType === Node.TEXT_NODE) {
      out += node.nodeValue ?? '';
      return;
    }
    if (node.nodeName === 'BR') {
      out += '\n';
      return;
    }
    const block = node !== root && (node.nodeName === 'DIV' || node.nodeName === 'P');
    if (block && out && !out.endsWith('\n')) out += '\n';
    node.childNodes.forEach(walk);
  };
  walk(root);
  return out;
}

export function LiveEditor({
  ref,
  placeholder,
  onUserEdit,
  onTextChange,
  onFocus,
  initialText,
  label = 'Ta note dictée',
  testId = 'editeur-dictee',
  compact = false,
  ligne = false,
  onEnter,
}: {
  ref?: Ref<LiveEditorHandle>;
  placeholder: string;
  onUserEdit?: () => void;
  onTextChange?: (text: string) => void;
  onFocus?: () => void;
  /** Texte de départ (lu une seule fois, au montage). */
  initialText?: string;
  label?: string;
  testId?: string;
  /** Plus petit, pour les questions du bilan guidé. */
  compact?: boolean;
  /** Une seule ligne au départ, qui grandit avec le texte (question au Coach). */
  ligne?: boolean;
  /** Entrée (sans Maj) : envoyer. Maj + Entrée garde le retour à la ligne. */
  onEnter?: () => void;
}) {
  const editorRef = useRef<HTMLDivElement>(null);
  const spanRef = useRef<HTMLSpanElement | null>(null);
  const caretRef = useRef<Range | null>(null);
  const composingRef = useRef(false);
  const queueRef = useRef<Op[]>([]);

  const refreshEmpty = () => {
    const el = editorRef.current;
    if (!el) return;
    const text = serialize(el);
    const hasInterim = Boolean(spanRef.current?.isConnected && spanRef.current.textContent);
    el.dataset.empty = String(text.trim().length === 0 && !hasInterim);
    onTextChange?.(text);
  };

  /** Curseur actuel dans la zone de texte, lu directement (l'événement selectionchange arrive en retard). */
  const liveCaret = (): Range | null => {
    const el = editorRef.current!;
    const sel = window.getSelection();
    if (document.activeElement !== el || !sel || sel.rangeCount === 0) return null;
    const r = sel.getRangeAt(0);
    if (!el.contains(r.startContainer) || spanRef.current?.contains(r.startContainer)) return null;
    const c = r.cloneRange();
    c.collapse(false);
    return c;
  };

  /**
   * Point d'insertion : avant l'aperçu en cours, sinon le curseur actuel, sinon le dernier curseur
   * connu, sinon la fin.
   */
  const insertionRange = (): Range => {
    const el = editorRef.current!;
    const span = spanRef.current;
    const range = document.createRange();
    if (span?.isConnected) {
      range.setStartBefore(span);
      range.collapse(true);
      return range;
    }
    const live = liveCaret();
    if (live) return live;
    const saved = caretRef.current;
    if (saved && el.contains(saved.startContainer)) return saved.cloneRange();
    range.selectNodeContents(el);
    range.collapse(false);
    return range;
  };

  const textAround = (point: Range): { before: string; after: string } => {
    const el = editorRef.current!;
    const pre = document.createRange();
    pre.selectNodeContents(el);
    pre.setEnd(point.startContainer, point.startOffset);
    const preFrag = pre.cloneContents();
    const post = document.createRange();
    post.selectNodeContents(el);
    post.setStart(point.startContainer, point.startOffset);
    const postFrag = post.cloneContents();
    return { before: serialize(preFrag), after: serialize(postFrag) };
  };

  const applyInterim = (text: string) => {
    const el = editorRef.current;
    if (!el) return;
    let span = spanRef.current;
    if (!text) {
      span?.remove();
      spanRef.current = null;
      refreshEmpty();
      return;
    }
    if (!span || !span.isConnected) {
      const point = insertionRange();
      span = document.createElement('span');
      span.dataset.interim = '';
      span.contentEditable = 'false';
      span.className = 'text-muted';
      span.setAttribute('aria-hidden', 'true');
      point.insertNode(span);
      spanRef.current = span;
    }
    const pre = document.createRange();
    pre.selectNodeContents(el);
    pre.setEndBefore(span);
    const before = serialize(pre.cloneContents());
    const needsSpace = before.length > 0 && !/\s$/.test(before) && !/^[\s,.;:!?…]/.test(text);
    span.textContent = (needsSpace ? ' ' : '') + text;
    span.scrollIntoView({ block: 'nearest' });
    refreshEmpty();
  };

  /** Position, en nombre de caractères (hors aperçu), du curseur de l'utilisateur. */
  const userCaretOffset = (): number | null => {
    const el = editorRef.current!;
    const sel = window.getSelection();
    if (document.activeElement !== el || !sel || sel.rangeCount === 0) return null;
    const r = sel.getRangeAt(0);
    if (!r.collapsed || !el.contains(r.startContainer)) return -1;
    const pre = document.createRange();
    pre.selectNodeContents(el);
    pre.setEnd(r.startContainer, r.startOffset);
    return serialize(pre.cloneContents()).length;
  };

  const applyCommit = (text: string, continuation: boolean) => {
    const el = editorRef.current;
    if (!el) return;
    const point = insertionRange();
    const { before, after } = textAround(point);
    const piece = joinSegment(before, text, after, continuation);
    const caretOffset = userCaretOffset();
    // Le curseur suit la dictée, sauf si tu l'as placé ailleurs pour corriger.
    const follow = caretOffset === null || caretOffset === before.length;
    spanRef.current?.remove();
    spanRef.current = null;
    if (piece) {
      point.insertNode(document.createTextNode(piece));
      el.normalize();
    }
    if (follow) {
      const r = rangeAtOffset(el, before.length + piece.length);
      caretRef.current = r;
      const sel = window.getSelection();
      if (caretOffset !== null && r && sel) {
        sel.removeAllRanges();
        sel.addRange(r.cloneRange());
      }
    }
    refreshEmpty();
  };

  const run = (op: Op) => {
    if (composingRef.current) {
      queueRef.current.push(op);
      return;
    }
    if (op.kind === 'interim') applyInterim(op.text);
    else applyCommit(op.text, op.continuation);
  };

  useImperativeHandle(ref, () => ({
    setInterim: (text) => run({ kind: 'interim', text }),
    commit: (text, continuation) => run({ kind: 'commit', text, continuation }),
    getText: () => (editorRef.current ? serialize(editorRef.current).trim() : ''),
    clear: () => {
      if (!editorRef.current) return;
      editorRef.current.textContent = '';
      spanRef.current = null;
      caretRef.current = null;
      refreshEmpty();
    },
  }));

  useEffect(() => {
    const onSelection = () => {
      const el = editorRef.current;
      const sel = window.getSelection();
      if (!el || !sel || sel.rangeCount === 0) return;
      const r = sel.getRangeAt(0);
      if (!el.contains(r.startContainer)) return;
      if (spanRef.current?.contains(r.startContainer)) return;
      const c = r.cloneRange();
      c.collapse(false);
      caretRef.current = c;
    };
    document.addEventListener('selectionchange', onSelection);
    if (initialText && editorRef.current && !editorRef.current.textContent) {
      editorRef.current.textContent = initialText;
    }
    refreshEmpty();
    return () => document.removeEventListener('selectionchange', onSelection);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      ref={editorRef}
      role="textbox"
      aria-multiline="true"
      aria-label={label}
      data-placeholder={placeholder}
      data-testid={testId}
      contentEditable="plaintext-only"
      suppressContentEditableWarning
      spellCheck
      lang="fr"
      onBeforeInput={() => onUserEdit?.()}
      onInput={refreshEmpty}
      onFocus={onFocus}
      onKeyDown={(e) => {
        if (onEnter && e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
          e.preventDefault();
          onEnter();
        }
      }}
      onCompositionStart={() => {
        composingRef.current = true;
      }}
      onCompositionEnd={() => {
        composingRef.current = false;
        const ops = queueRef.current;
        queueRef.current = [];
        ops.forEach(run);
      }}
      className={`vt-editor vt-scroll overflow-y-auto border border-line bg-surface leading-relaxed whitespace-pre-wrap text-text outline-none focus:border-accent ${
        ligne ? 'max-h-40 min-h-12 rounded-xl px-3.5 py-2.5 text-base' : `max-h-[50vh] rounded-2xl p-4 text-[17px] ${compact ? 'min-h-24' : 'min-h-48'}`
      }`}
    />
  );
}

/** Range placée à `offset` caractères du début du texte (hors aperçu). */
function rangeAtOffset(root: HTMLElement, offset: number): Range | null {
  let remaining = offset;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) =>
      n.parentElement?.closest('[data-interim]') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
  });
  let node = walker.nextNode();
  let last: Node | null = null;
  while (node) {
    const len = node.nodeValue?.length ?? 0;
    if (remaining <= len) {
      const r = document.createRange();
      r.setStart(node, remaining);
      r.collapse(true);
      return r;
    }
    remaining -= len;
    last = node;
    node = walker.nextNode();
  }
  const r = document.createRange();
  if (last) r.setStartAfter(last);
  else r.selectNodeContents(root);
  r.collapse(false);
  return r;
}
