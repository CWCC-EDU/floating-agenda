import { useState } from 'react';
import { extractNoteTasks } from './lib/noteTasks';
import { taskTimeLabel } from './lib/taskTime';

export default function NoteTaskImport({ noteId, text, selection, onClose, onSaved }: {
  noteId: string;
  text: string;
  selection: string;
  onClose(): void;
  onSaved(count: number): void;
}) {
  const [mode, setMode] = useState(selection.trim() ? 'selection' : 'lines');
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const drafts = extractNoteTasks(mode === 'selection' ? selection : text, undefined, mode !== 'whole');
  return <div className="note-import" role="dialog" aria-modal="true" aria-label="提取至日历" onKeyDown={event => { if (event.key === 'Escape' && !busy) onClose(); }}>
    <header><strong>提取至日历</strong><button type="button" disabled={busy} onClick={onClose}>取消</button></header>
    <select autoFocus aria-label="提取方式" disabled={busy} value={mode} onChange={event => {
      setMode(event.target.value);
      setRequestId(crypto.randomUUID());
      setError('');
    }}>
      <option value="lines">逐行提取</option>
      <option value="whole">整张作为一条</option>
      {selection.trim() && <option value="selection">仅提取选中文字</option>}
    </select>
    <ul aria-label="待导入日程">
      {drafts.slice(0, 100).map((draft, index) => <li key={index}>
        <time>{draft.date} {taskTimeLabel(draft.time, draft.endTime)}</time>
        <span>{draft.title}</span>
      </li>)}
    </ul>
    {!drafts.length && <p>没有可提取的日程</p>}
    {drafts.length > 100 && <p>一次最多添加 100 条，可以分段选取。</p>}
    {error && <p role="status">{error}</p>}
    <button className="note-import-submit" type="button" disabled={busy || !drafts.length || drafts.length > 100} onClick={async () => {
      if (!window.desktop) return;
      setError('');
      setBusy(true);
      try {
        await window.desktop.importNoteTasks(noteId, requestId, drafts);
        onSaved(drafts.length);
      } catch {
        setError('添加失败，请重试。');
      } finally {
        setBusy(false);
      }
    }}>添加 {drafts.length} 条日程</button>
  </div>;
}
