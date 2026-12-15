import { Bold, CalendarPlus, ImagePlus, Italic, List, ListTree, Minus, PaintBucket, Palette, Pin, Plus, Strikethrough, StickyNote as StickyNoteIcon, Underline, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, MouseEvent, PointerEvent } from 'react';
import NoteTaskImport from './NoteTaskImport';
import { ScreenColorButton } from './components/ScreenColorButton';
import { readableTextColor } from './lib/appearance';
import type { NoteFormat, NotePatch, NoteStatePayload } from './types';
import { NOTE_COLORS, applyNotePatch, cleanNoteHtml, noteCheckHtml, noteImageElement, setNoteCheck } from './lib/noteFormat';

const TEXT_TOOLS = [
  { label: '加粗', icon: Bold, command: 'bold' },
  { label: '斜体', icon: Italic, command: 'italic' },
  { label: '下划线', icon: Underline, command: 'underline' },
  { label: '删除线', icon: Strikethrough, command: 'strikeThrough' },
  { label: '项目符号', icon: List, command: 'insertUnorderedList' },
] as const;
type FormatCommand = typeof TEXT_TOOLS[number]['command'];
type NoteContent = Pick<NotePatch, 'text' | 'richText'>;

export default function NoteWindow() {
  const noteId = new URLSearchParams(window.location.search).get('id') ?? '';
  const [data, setData] = useState<NoteStatePayload | null>(null);
  const dragFrame = useRef<number | null>(null);
  const dragging = useRef<number | null>(null);
  const editingRef = useRef(false);
  const editorRef = useRef<HTMLDivElement>(null);
  const [hasSelection, setHasSelection] = useState(false);
  const [showColors, setShowColors] = useState(false);
  const [showBackground, setShowBackground] = useState(false);
  const [importSelection, setImportSelection] = useState<string | null>(null);
  const [imageStatus, setImageStatus] = useState('');
  const [insertingImage, setInsertingImage] = useState(false);
  const formatRange = useRef<Range | null>(null);
  const localImage = useRef<{ id: string; range: Range | null } | null>(null);
  const knownImages = useRef(new Set<string>());
  const activeImages = useRef<string[]>([]);
  const hydrated = useRef(false);
  const shownContent = useRef<NoteContent | null>(null);
  const pendingContent = useRef<NoteContent | null>(null);
  const noteText = data?.note.text;
  const richText = data?.note.richText;
  const attachedImages = data?.note.images;
  const defaultColor = data?.note.backgroundColor
    ? readableTextColor(data.note.backgroundColor, data.appearance.noteTextColor, true)
    : data?.appearance.noteTextColor;
  const desktop = window.desktop;

  useEffect(() => {
    if (!desktop || !noteId) return;
    let active = true;
    const receive = (payload: NoteStatePayload | null) => {
      if (!active || !payload || payload.note.id !== noteId) return;
      const pending = pendingContent.current;
      if (pending && pending.text === payload.note.text && pending.richText === payload.note.richText) {
        pendingContent.current = null;
      }
      const local = pending ?? (editingRef.current ? shownContent.current : null);
      setData(local ? { ...payload, note: { ...payload.note, ...local } } : payload);
    };
    const unsubscribe = desktop.onNoteState(receive);
    void desktop.noteReady(noteId).then(receive).catch(console.error);
    return () => {
      active = false;
      unsubscribe();
    };
  }, [desktop, noteId]);

  const update = useCallback((patch: NotePatch) => {
    setData((current) => current ? { ...current, note: applyNotePatch(current.note, patch) } : current);
    desktop?.sendNoteChange(noteId, patch);
  }, [desktop, noteId]);

  const saveContent = useCallback(() => {
    const editor = editorRef.current;
    if (!editor) return;
    const text = editor.innerText.replaceAll('\u00a0', ' ');
    const patch = { text, richText: cleanNoteHtml(editor.innerHTML) };
    const present = new Set(Array.from(editor.querySelectorAll<HTMLImageElement>('img[data-note-image]'), image => image.dataset.noteImage));
    const removedImageIds = activeImages.current.filter(id => knownImages.current.has(id) && !present.has(id));
    if (!removedImageIds.length && shownContent.current?.text === patch.text && shownContent.current.richText === patch.richText) return;
    shownContent.current = patch;
    pendingContent.current = patch;
    editor.dataset.empty = String(!text.trim() && !present.size);
    if (removedImageIds.length) activeImages.current = activeImages.current.filter(id => !removedImageIds.includes(id));
    update({ ...patch, removedImageIds });
  }, [update]);

  useLayoutEffect(() => {
    const editor = editorRef.current;
    if (!editor || noteText === undefined) return;
    const shown = shownContent.current;
    const replaceBody = (!shown || shown.text !== noteText || shown.richText !== richText)
      && !pendingContent.current && (!editingRef.current || !shown);
    if (replaceBody) {
      if (richText === undefined) editor.textContent = noteText;
      else editor.innerHTML = cleanNoteHtml(richText);
      shownContent.current = { text: noteText, richText };
    }

    const images = new Map(attachedImages?.map(image => [image.id, image.src]));
    activeImages.current = [...images.keys()];
    const rendered = new Set<string>();
    editor.querySelectorAll<HTMLImageElement>('img[data-note-image]').forEach(element => {
      const id = element.dataset.noteImage!;
      const src = images.get(id);
      if (!src) { element.remove(); return; }
      if (element.getAttribute('src') !== src) element.src = src;
      rendered.add(id);
    });

    let inserted = false;
    images.forEach((source, id) => {
      if (rendered.has(id) || (knownImages.current.has(id) && !replaceBody)) return;
      const pending = localImage.current?.id === id ? localImage.current : null;
      const anchor = hydrated.current && !replaceBody ? (pending ? pending.range : formatRange.current) : null;
      const image = noteImageElement(id);
      image.src = source;
      if (anchor && editor.contains(anchor.commonAncestorContainer)) {
        const caret = anchor.cloneRange();
        caret.collapse(false);
        caret.insertNode(image);
        caret.setStartAfter(image);
        caret.collapse(true);
        formatRange.current = caret;
        if (document.activeElement === editor) {
          const selection = window.getSelection();
          selection?.removeAllRanges();
          selection?.addRange(caret);
        }
      } else editor.append(image);
      if (pending) localImage.current = null;
      rendered.add(id);
      inserted = true;
    });
    images.forEach((_src, id) => knownImages.current.add(id));
    hydrated.current = true;
    editor.dataset.empty = String(!noteText.trim() && !rendered.size);
    if (inserted) saveContent();
  }, [attachedImages, noteText, richText, saveContent]);

  const applyFormat = useCallback((format: NoteFormat | { type: FormatCommand }) => {
    const editor = editorRef.current;
    const range = formatRange.current;
    const selection = window.getSelection();
    if (!editor || !selection) return;
    const containsRange = range && editor.contains(range.commonAncestorContainer);
    const atCaret = format.type === 'checkbox' || format.type === 'insertUnorderedList';
    if (!atCaret && (!containsRange || range.collapsed)) return;
    editor.focus({ preventScroll: true });
    if (containsRange) {
      selection.removeAllRanges();
      selection.addRange(range);
    } else selection.collapse(editor, editor.childNodes.length);
    if (format.type === 'checkbox') {
      selection.collapseToEnd();
      document.execCommand('insertHTML', false, noteCheckHtml(false) + '&nbsp;');
    } else if (format.type === 'color') {
      document.execCommand('foreColor', false, format.color || defaultColor);
    } else {
      document.execCommand(format.type === 'strike' ? 'strikeThrough' : format.type);
    }
    saveContent();
  }, [defaultColor, saveContent]);

  async function insertImage() {
    if (!desktop || insertingImage) return;
    setInsertingImage(true);
    setImageStatus('');
    const id = crypto.randomUUID();
    localImage.current = { id, range: formatRange.current?.cloneRange() ?? null };
    try {
      if (!await desktop.insertNoteImage(noteId, id) && localImage.current?.id === id) localImage.current = null;
    } catch {
      if (localImage.current?.id === id) localImage.current = null;
      setImageStatus('无法插入图片，请检查文件大小和格式。');
    } finally {
      setInsertingImage(false);
    }
  }

  useEffect(() => desktop?.onNoteFormat(applyFormat), [applyFormat, desktop]);

  useEffect(() => {
    function rememberSelection() {
      const editor = editorRef.current;
      const selection = window.getSelection();
      if (!editor || !selection?.rangeCount || !selection.focusNode) return;
      const range = selection.getRangeAt(0);
      if (!editor.contains(range.commonAncestorContainer)) return;
      formatRange.current = range.cloneRange();
      setHasSelection(!range.collapsed);
      if (range.collapsed) setShowColors(false);
    }
    document.addEventListener('selectionchange', rememberSelection);
    return () => document.removeEventListener('selectionchange', rememberSelection);
  }, []);

  if (!data || !noteId) return null;

  const { note, appearance, pinned } = data;
  const alpha = Math.round(appearance.noteOpacity / 100 * 255).toString(16).padStart(2, '0');
  const style = {
    '--note-background': `${note.backgroundColor || appearance.backgroundColor}${alpha}`,
    '--note-color': defaultColor,
    '--note-font-family': appearance.noteFontFamily,
    '--note-font-size': `${appearance.noteFontSize}px`,
    '--note-row-gap': `${appearance.noteRowGap}px`,
  } as CSSProperties;

  function openFormatMenu(event: MouseEvent<HTMLDivElement>) {
    event.preventDefault();
    const selection = window.getSelection();
    const range = selection && selection.rangeCount ? selection.getRangeAt(0) : null;
    formatRange.current = range && event.currentTarget.contains(range.commonAncestorContainer) ? range.cloneRange() : null;
    desktop?.showNoteFormatMenu(noteId, event.clientX, event.clientY, formatRange.current?.collapsed === false);
  }

  function toggleCheck(target: EventTarget) {
    if (!(target instanceof HTMLElement) || target.dataset.noteCheck === undefined) return false;
    setNoteCheck(target, target.dataset.noteCheck !== '1');
    saveContent();
    return true;
  }

  function startDrag(event: PointerEvent<HTMLElement>, resize = false) {
    if (!desktop || event.button !== 0 || !event.isPrimary || (event.target as HTMLElement).closest('button')) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragging.current = event.pointerId;
    desktop.startNoteDrag(noteId, event.clientX, event.clientY, resize);
  }

  function moveDrag(event: PointerEvent<HTMLElement>) {
    if (dragging.current !== event.pointerId || dragFrame.current !== null) return;
    dragFrame.current = requestAnimationFrame(() => {
      dragFrame.current = null;
      if (dragging.current !== null) desktop?.moveNoteDrag(noteId);
    });
  }

  function stopDrag(event: PointerEvent<HTMLElement>) {
    if (dragging.current !== event.pointerId) return;
    if (dragFrame.current !== null) {
      cancelAnimationFrame(dragFrame.current);
      dragFrame.current = null;
    }
    if (event.type === 'pointerup') desktop?.moveNoteDrag(noteId);
    dragging.current = null;
    desktop?.endNoteDrag(noteId);
  }

  return (
    <div className="note-window-root">
      <aside className="notes-panel note-window-panel" style={style} aria-label="桌面便签">
        <header inert={importSelection !== null} title="按住拖动便签" onPointerDown={event => startDrag(event)} onPointerMove={moveDrag} onPointerUp={stopDrag} onPointerCancel={stopDrag} onLostPointerCapture={stopDrag}>
          <StickyNoteIcon size={15} />
          <strong>便签</strong>
          <button type="button" aria-label="便签列表" title="便签列表" onClick={() => desktop?.openNoteList()}><ListTree size={15} /></button>
          <button type="button" aria-label="便签背景" title="便签背景" aria-expanded={showBackground} onClick={() => setShowBackground(open => !open)}><PaintBucket size={15} /></button>
          <button type="button" aria-label="置顶便签" aria-pressed={pinned} title={pinned ? '取消置顶' : '置顶便签'} onClick={() => desktop?.toggleNotePin(noteId)}><Pin size={15} fill={pinned ? 'currentColor' : 'none'} /></button>
          <button type="button" aria-label="新增便签" title="新增便签" onClick={() => desktop?.newNote()}><Plus size={15} /></button>
          <button type="button" aria-label="最小化便签" title="最小化便签（保留内容）" onClick={() => desktop?.closeNote(noteId)}><Minus size={15} /></button>
          <button type="button" aria-label="销毁便签" title="销毁便签" onClick={() => { if (window.confirm('永久销毁这张便签？')) desktop?.deleteNote(noteId); }}><Trash2 size={15} /></button>
        </header>
        {showBackground && <div className="note-background-tools" inert={importSelection !== null}>
          <label>背景色 <input aria-label="当前便签背景色" type="color" value={note.backgroundColor || appearance.backgroundColor}
            onChange={event => update({ backgroundColor: event.target.value })} /></label>
          <ScreenColorButton onPick={backgroundColor => update({ backgroundColor })} />
          <button type="button" onClick={() => { update({ backgroundColor: '' }); setShowBackground(false); }}>恢复默认</button>
        </div>}
        <div className="note-window-body" inert={importSelection !== null}>
          <div className={`sticky-note ${note.completed ? 'is-completed' : ''}`} data-background={appearance.noteTextBackground}>
            {appearance.showNoteCheckbox && <input type="checkbox" aria-label="完成便签" checked={note.completed} onChange={(event) => update({ completed: event.target.checked })} />}
            <div className="note-content"><div
              ref={editorRef}
              className="note-rich-editor"
              contentEditable
              suppressContentEditableWarning
              role="textbox"
              aria-label="便签内容"
              aria-multiline="true"
              onContextMenu={openFormatMenu}
              onFocus={() => { editingRef.current = true; }}
              onBlur={() => { editingRef.current = false; }}
              onInput={saveContent}
              onClick={(event) => {
                if (toggleCheck(event.target)) event.preventDefault();
                else if (event.target instanceof HTMLImageElement && event.target.dataset.noteImage) {
                  const range = document.createRange();
                  range.selectNode(event.target);
                  const selection = window.getSelection();
                  event.currentTarget.focus({ preventScroll: true });
                  selection?.removeAllRanges();
                  selection?.addRange(range);
                }
              }}
              onKeyDown={(event) => {
                if ((event.key === ' ' || event.key === 'Enter') && toggleCheck(event.target)) event.preventDefault();
              }}
              onPaste={(event) => {
                event.preventDefault();
                document.execCommand('insertText', false, event.clipboardData.getData('text/plain'));
              }}
              onDrop={(event) => event.preventDefault()}
            />
            </div>
          </div>
        </div>
        <footer className="note-format-bar" inert={importSelection !== null} aria-label="便签文字格式" onMouseDown={(event) => event.preventDefault()}>
          <div className="note-format-actions">
            {TEXT_TOOLS.map(({ label, icon: Icon, command }) => <button key={command} type="button" disabled={command !== 'insertUnorderedList' && !hasSelection}
              aria-label={label} title={label} onClick={() => { setShowColors(false); applyFormat({ type: command }); }}><Icon size={14} /></button>)}
            <button type="button" disabled={!note.text.trim()} aria-label="提取至日历" title="提取至日历" onClick={() => setImportSelection(formatRange.current?.toString() ?? '')}><CalendarPlus size={14} /></button>
            <button type="button" disabled={insertingImage} aria-label="插入图片" title="插入图片" onClick={() => void insertImage()}><ImagePlus size={14} /></button>
            <button type="button" disabled={!hasSelection} aria-expanded={showColors} aria-label="字体颜色" title="选择文字后更改字体颜色" onClick={() => setShowColors((open) => !open)}><Palette size={14} /></button>
          </div>
          {showColors && hasSelection && <div className="note-format-colors" aria-label="字体颜色选项">
            {[{ label: '默认颜色', value: '' }, ...NOTE_COLORS].map(({ label, value }) => (
              <button key={label} type="button" className="note-format-swatch" aria-label={label} title={label} style={{ backgroundColor: value || defaultColor }} onClick={() => {
                setShowColors(false);
                applyFormat({ type: 'color', color: value });
              }} />
            ))}
            <ScreenColorButton onPick={color => { applyFormat({ type: 'color', color }); setShowColors(false); }} />
          </div>}
          {imageStatus && <span className="note-format-status" role="status">{imageStatus}</span>}
        </footer>
        <div className="note-resize-grip" aria-hidden="true" title="拖动调整大小" onPointerDown={event => startDrag(event, true)}
          onPointerMove={moveDrag} onPointerUp={stopDrag} onPointerCancel={stopDrag} onLostPointerCapture={stopDrag} />
        {importSelection !== null && <NoteTaskImport noteId={noteId} text={note.text} selection={importSelection}
          onClose={() => setImportSelection(null)} onSaved={count => { setImportSelection(null); setImageStatus('已添加 ' + count + ' 条日程'); }} />}
      </aside>
    </div>
  );
}
