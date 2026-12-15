import { Plus, X } from 'lucide-react';
import { useRef, useState } from 'react';
import type { Settings, Task, TaskSubtask } from '../types';

export function TaskDetails({ task, order, onChange, onClose }: {
  task: Task;
  order: Settings['taskExtrasOrder'];
  onChange(patch: Partial<Task>): void;
  onClose(): void;
}) {
  const [newTitle, setNewTitle] = useState('');
  const subtasks = task.subtasks ?? [];
  const draft = useRef('');
  const commitNewSubtask = () => {
    const title = draft.current.trim();
    if (!title) return;
    draft.current = '';
    setNewTitle('');
    onChange({ subtasks: [...subtasks, { id: crypto.randomUUID(), title, completed: false }] });
  };

  function changeSubtask(id: string, patch: Partial<TaskSubtask>) {
    onChange({ subtasks: subtasks.map(item => item.id === id ? { ...item, ...patch } : item) });
  }

  const remarks = <label className="task-detail-note">备注<textarea aria-label="任务备注" rows={4}
    value={task.notes} placeholder="记录这个任务的补充信息" onChange={event => onChange({ notes: event.target.value })} /></label>;

  return <section className="task-detail-pane" aria-label="任务子任务与备注">
    <header>
      <h3 title={task.title}>{task.title}</h3>
      <button type="button" className="icon-button" aria-label="返回日程列表" onClick={onClose}><X size={17} /></button>
    </header>
    {order === 'notes-first' && remarks}
    <fieldset className="task-detail-subtasks">
      <legend>子任务</legend>
      {subtasks.map(item => <div key={item.id} className="task-subtask">
        <input type="checkbox" checked={item.completed} aria-label={'完成子任务：' + item.title}
          onChange={event => changeSubtask(item.id, { completed: event.target.checked })} />
        <input type="text" aria-label="子任务名称" value={item.title}
          onChange={event => changeSubtask(item.id, { title: event.target.value })} />
        <button type="button" aria-label={'删除子任务：' + item.title}
          onClick={() => onChange({ subtasks: subtasks.filter(entry => entry.id !== item.id) })}><X size={13} /></button>
      </div>)}
      <form className="task-subtask" onSubmit={event => {
        event.preventDefault();
        commitNewSubtask();
      }}>
        <input aria-label="新子任务" placeholder="添加子任务" value={newTitle}
          onChange={event => { draft.current = event.target.value; setNewTitle(event.target.value); }} onBlur={commitNewSubtask} />
        <button type="submit" aria-label="添加子任务" disabled={!newTitle.trim()}><Plus size={15} /></button>
      </form>
    </fieldset>
    {order === 'subtasks-first' && remarks}
    <footer><button type="button" onClick={onClose}>完成编辑</button></footer>
  </section>;
}
