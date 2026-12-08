import { useMemo, useState } from 'react';
import {
  CalendarPlus,
  CheckCircle2,
  Circle,
  Plus,
  Sparkles,
  Star,
  Trash2,
} from 'lucide-react';
import { formatMessage } from '../../shared/i18n';
import { parseQuickTaskCommand } from '../../shared/voiceTaskParser';
import type {
  AppBootstrapData,
  TaskItem,
  TaskPriority,
  TaskRecurrence,
  TaskSubtask,
} from '../../shared/types';
import { useI18n } from '../state/i18nContext';
import { ModalDialog } from './ModalDialog';

interface TasksViewProps {
  tasks: TaskItem[];
  onRefreshData: (nextData: AppBootstrapData) => void;
  onShowToast: (msg: string, isError?: boolean) => void;
}

type SmartFilter = 'MY_DAY' | 'IMPORTANT' | 'PLANNED' | 'ALL' | 'COMPLETED';

function toDateInputValue(ms: number | null): string {
  if (!ms) return '';
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function TasksView({ tasks, onRefreshData, onShowToast }: TasksViewProps) {
  const { language, locales, t } = useI18n();
  const dict = locales[language] ?? {};
  const fallback = locales.en ?? {};
  const localeCode = language === 'de' ? 'de-DE' : 'en-US';

  const [smartFilter, setSmartFilter] = useState<SmartFilter>('ALL');
  const [selectedList, setSelectedList] = useState<string>('ALL');
  const [quickInput, setQuickInput] = useState('');

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [listName, setListName] = useState('Inbox');
  const [priority, setPriority] = useState<TaskPriority>('MEDIUM');
  const [recurrence, setRecurrence] = useState<TaskRecurrence>('NONE');
  const [dueDateStr, setDueDateStr] = useState('');
  const [isMyDay, setIsMyDay] = useState(false);
  const [isImportant, setIsImportant] = useState(false);
  const [subtasks, setSubtasks] = useState<TaskSubtask[]>([]);
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');

  const listNames = useMemo(() => {
    return Array.from(new Set(tasks.map((task) => task.listName).filter(Boolean)));
  }, [tasks]);

  const counts = useMemo(() => {
    const endOfToday = new Date();
    endOfToday.setHours(23, 59, 59, 999);
    const open = tasks.filter((task) => !task.isCompleted);
    const today = open.filter(
      (task) => task.isMyDay || (task.dueDate !== null && task.dueDate <= endOfToday.getTime())
    );
    return { open: open.length, today: today.length };
  }, [tasks]);

  const visibleTasks = useMemo(() => {
    return tasks
      .filter((task) => {
        if (selectedList !== 'ALL' && task.listName !== selectedList) return false;
        switch (smartFilter) {
          case 'MY_DAY':
            return !task.isCompleted && task.isMyDay;
          case 'IMPORTANT':
            return !task.isCompleted && (task.isImportant || task.priority === 'HIGH');
          case 'PLANNED':
            return !task.isCompleted && task.dueDate !== null;
          case 'COMPLETED':
            return task.isCompleted;
          case 'ALL':
          default:
            return !task.isCompleted;
        }
      })
      .sort((a, b) => b.createdAt - a.createdAt);
  }, [tasks, smartFilter, selectedList]);

  const handleQuickAdd = async () => {
    if (!quickInput.trim()) return;
    const parsed = parseQuickTaskCommand(quickInput);
    try {
      const next = await window.tileApi.upsertTask({
        title: parsed.title,
        description: '',
        dueDate: parsed.dueDateMillis,
        priority: parsed.isImportant ? 'HIGH' : 'MEDIUM',
        isCompleted: false,
        linkedEmailId: null,
        accountId: null,
        createdAt: Date.now(),
        isAiExtracted: false,
        isMyDay: parsed.isMyDay || smartFilter === 'MY_DAY',
        isImportant: parsed.isImportant || smartFilter === 'IMPORTANT',
        listName: selectedList !== 'ALL' ? selectedList : 'Inbox',
        subtasks: [],
        reminderAt: null,
        recurrence: 'NONE',
        linkedEventId: null,
      });
      onRefreshData(next);
      setQuickInput('');
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : String(err), true);
    }
  };

  const openEditor = (task: TaskItem | null) => {
    setEditingTask(task);
    if (task) {
      setTitle(task.title);
      setDescription(task.description);
      setListName(task.listName || 'Inbox');
      setPriority(task.priority);
      setRecurrence(task.recurrence);
      setDueDateStr(toDateInputValue(task.dueDate));
      setIsMyDay(task.isMyDay);
      setIsImportant(task.isImportant);
      setSubtasks(task.subtasks ?? []);
    } else {
      setTitle('');
      setDescription('');
      setListName(selectedList !== 'ALL' ? selectedList : 'Inbox');
      setPriority('MEDIUM');
      setRecurrence('NONE');
      setDueDateStr('');
      setIsMyDay(smartFilter === 'MY_DAY');
      setIsImportant(smartFilter === 'IMPORTANT');
      setSubtasks([]);
    }
    setNewSubtaskTitle('');
    setEditorOpen(true);
  };

  const handleSaveEditor = async () => {
    if (!title.trim()) return;
    const dueMs = dueDateStr ? new Date(`${dueDateStr}T12:00:00`).getTime() : null;
    try {
      const next = await window.tileApi.upsertTask({
        id: editingTask?.id,
        title: title.trim(),
        description,
        dueDate: dueMs,
        priority,
        isCompleted: editingTask?.isCompleted ?? false,
        linkedEmailId: editingTask?.linkedEmailId ?? null,
        accountId: editingTask?.accountId ?? null,
        createdAt: editingTask?.createdAt ?? Date.now(),
        isAiExtracted: editingTask?.isAiExtracted ?? false,
        isMyDay,
        isImportant,
        listName: listName.trim() || 'Inbox',
        subtasks,
        reminderAt: editingTask?.reminderAt ?? null,
        recurrence,
        linkedEventId: editingTask?.linkedEventId ?? null,
      });
      onRefreshData(next);
      setEditorOpen(false);
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : String(err), true);
    }
  };

  const handleAddToCalendar = async (task: TaskItem) => {
    const start = task.dueDate ?? Date.now() + 3600_000;
    try {
      const next = await window.tileApi.upsertCalendarEvent(
        {
          remoteId: null,
          accountId: 'LOCAL',
          accountEmail: '',
          title: task.title,
          description: task.description,
          location: '',
          startMillis: start,
          endMillis: start + 3600_000,
          isAllDay: false,
          organizer: '',
          attendeesCsv: '',
          rsvpStatus: 'ACCEPTED',
          recurrence: 'NONE',
          reminderMinutes: 15,
          colorIndex: 2,
          linkedEmailId: task.linkedEmailId,
          linkedTaskId: task.id,
          source: 'TASK',
        },
        false
      );
      onRefreshData(next);
      onShowToast(t('tasks.to_calendar'));
    } catch (err) {
      onShowToast(err instanceof Error ? err.message : String(err), true);
    }
  };

  return (
    <div className="h-full flex flex-col min-h-0 p-6 gap-4 max-w-5xl mx-auto">
      <div className="flex items-center justify-between gap-3 flex-wrap shrink-0">
        <div>
          <h1 className="text-xl font-bold">{t('tasks.title')}</h1>
          <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
            {formatMessage(dict, fallback, 'tasks.summary', {
              open: counts.open,
              today: counts.today,
            })}
          </p>
        </div>

        <button
          type="button"
          onClick={() => openEditor(null)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer"
          style={{
            backgroundColor: 'var(--primary)',
            color: 'var(--on-primary)',
          }}
        >
          <Plus className="w-4 h-4" />
          <span>{t('tasks.new_task')}</span>
        </button>
      </div>

      {/* Quick-add bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleQuickAdd();
        }}
        className="flex items-center gap-2 shrink-0"
      >
        <input
          type="text"
          value={quickInput}
          onChange={(e) => setQuickInput(e.target.value)}
          placeholder={t('tasks.quick_add_placeholder')}
          className="flex-1 px-4 py-2.5 rounded-2xl border text-sm"
          style={{
            backgroundColor: 'var(--surface)',
            borderColor: 'var(--outline)',
            color: 'var(--text)',
          }}
        />
        <button
          type="submit"
          className="px-4 py-2.5 rounded-2xl text-xs font-semibold cursor-pointer"
          style={{
            backgroundColor: 'var(--primary)',
            color: 'var(--on-primary)',
          }}
        >
          {t('common.add')}
        </button>
      </form>

      {/* Filter pills & List filter */}
      <div className="flex items-center justify-between gap-2 flex-wrap shrink-0">
        <div className="flex items-center gap-1.5 flex-wrap">
          {(
            [
              ['MY_DAY', 'tasks.filter_my_day'],
              ['IMPORTANT', 'tasks.filter_important'],
              ['PLANNED', 'tasks.filter_planned'],
              ['ALL', 'tasks.filter_all'],
              ['COMPLETED', 'tasks.filter_done'],
            ] as Array<[SmartFilter, string]>
          ).map(([key, labelKey]) => (
            <button
              key={key}
              type="button"
              onClick={() => setSmartFilter(key)}
              className="px-3 py-1.5 rounded-full border text-xs font-medium cursor-pointer"
              style={{
                backgroundColor: smartFilter === key ? 'var(--primary-container)' : 'transparent',
                color: smartFilter === key ? 'var(--on-primary-container)' : 'var(--text-secondary)',
                borderColor: smartFilter === key ? 'var(--primary)' : 'var(--outline)',
              }}
            >
              {t(labelKey)}
            </button>
          ))}
        </div>

        {listNames.length > 0 && (
          <select
            value={selectedList}
            onChange={(e) => setSelectedList(e.target.value)}
            className="px-3 py-1.5 rounded-xl border text-xs"
            style={{
              backgroundColor: 'var(--surface)',
              borderColor: 'var(--outline)',
              color: 'var(--text)',
            }}
          >
            <option value="ALL">{t('calendar.filter_all')}</option>
            {listNames.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Task List */}
      <div className="flex-1 overflow-y-auto space-y-2.5 min-h-0">
        {visibleTasks.length === 0 ? (
          <p className="text-xs py-12 text-center" style={{ color: 'var(--text-secondary)' }}>
            {t('tasks.empty')}
          </p>
        ) : (
          visibleTasks.map((task) => (
            <div
              key={task.id}
              className="p-3.5 rounded-2xl border flex items-start justify-between gap-3"
              style={{
                backgroundColor: 'var(--surface)',
                borderColor: 'var(--outline-var)',
              }}
            >
              <div className="flex items-start gap-3 min-w-0 flex-1">
                <button
                  type="button"
                  onClick={async () => {
                    const next = await window.tileApi.upsertTask({
                      ...task,
                      isCompleted: !task.isCompleted,
                    });
                    onRefreshData(next);
                  }}
                  className="mt-0.5 cursor-pointer shrink-0"
                  style={{ color: task.isCompleted ? '#10B981' : 'var(--primary)' }}
                >
                  {task.isCompleted ? (
                    <CheckCircle2 className="w-5 h-5" />
                  ) : (
                    <Circle className="w-5 h-5" />
                  )}
                </button>

                <div
                  className="min-w-0 flex-1 cursor-pointer"
                  onClick={() => openEditor(task)}
                >
                  <div className="flex items-center gap-2 flex-wrap">
                    <p
                      className={`text-sm font-semibold ${
                        task.isCompleted ? 'line-through opacity-60' : ''
                      }`}
                    >
                      {task.title}
                    </p>
                    {task.isAiExtracted && (
                      <span
                        className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-bold"
                        style={{
                          backgroundColor: 'var(--primary-container)',
                          color: 'var(--on-primary-container)',
                        }}
                      >
                        <Sparkles className="w-2.5 h-2.5" /> AI
                      </span>
                    )}
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                        task.priority === 'HIGH'
                          ? 'bg-red-500/15 text-red-600 dark:text-red-400'
                          : task.priority === 'LOW'
                            ? 'bg-slate-500/15 text-slate-600 dark:text-slate-400'
                            : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {t(`tasks.priority_${task.priority}`)}
                    </span>
                    <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      {task.listName}
                    </span>
                  </div>

                  {task.description && (
                    <p className="text-xs mt-1 line-clamp-2" style={{ color: 'var(--text-secondary)' }}>
                      {task.description}
                    </p>
                  )}

                  {task.dueDate && (
                    <p className="text-[11px] mt-1" style={{ color: 'var(--primary)' }}>
                      {new Intl.DateTimeFormat(localeCode, { dateStyle: 'medium' }).format(
                        new Date(task.dueDate)
                      )}
                    </p>
                  )}

                  {task.subtasks.length > 0 && (
                    <div className="mt-2 space-y-1">
                      {task.subtasks.map((sub) => (
                        <button
                          key={sub.id}
                          type="button"
                          onClick={async (e) => {
                            e.stopPropagation();
                            const updatedSubs = task.subtasks.map((s) =>
                              s.id === sub.id ? { ...s, isDone: !s.isDone } : s
                            );
                            const next = await window.tileApi.upsertTask({
                              ...task,
                              subtasks: updatedSubs,
                            });
                            onRefreshData(next);
                          }}
                          className="flex items-center gap-1.5 text-xs cursor-pointer"
                        >
                          {sub.isDone ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                          ) : (
                            <Circle className="w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} />
                          )}
                          <span className={sub.isDone ? 'line-through opacity-60' : ''}>
                            {sub.title}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={async () => {
                    const next = await window.tileApi.upsertTask({
                      ...task,
                      isImportant: !task.isImportant,
                    });
                    onRefreshData(next);
                  }}
                  className="p-1.5 rounded-lg cursor-pointer"
                >
                  <Star
                    className={`w-4 h-4 ${
                      task.isImportant ? 'fill-amber-400 text-amber-400' : ''
                    }`}
                  />
                </button>
                <button
                  type="button"
                  title={t('tasks.to_calendar')}
                  onClick={() => void handleAddToCalendar(task)}
                  className="p-1.5 rounded-lg border cursor-pointer hover:bg-black/5 dark:hover:bg-white/5"
                  style={{ borderColor: 'var(--outline-var)' }}
                >
                  <CalendarPlus className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const next = await window.tileApi.deleteTask(task.id);
                    onRefreshData(next);
                  }}
                  className="p-1.5 rounded-lg text-red-500 hover:bg-red-500/10 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Task Editor Modal */}
      <ModalDialog
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={editingTask ? t('tasks.edit_task') : t('tasks.new_task')}
        closeLabel={t('common.close')}
      >
        <div className="space-y-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">{t('calendar.event_title')}</label>
            <input
              type="text"
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border"
              style={{
                backgroundColor: 'var(--bg)',
                borderColor: 'var(--outline)',
                color: 'var(--text)',
              }}
            />
          </div>

          <div>
            <label className="block font-semibold mb-1">{t('calendar.event_description')}</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border"
              style={{
                backgroundColor: 'var(--bg)',
                borderColor: 'var(--outline)',
                color: 'var(--text)',
              }}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">{t('tasks.list_label')}</label>
              <input
                type="text"
                value={listName}
                onChange={(e) => setListName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border"
                style={{
                  backgroundColor: 'var(--bg)',
                  borderColor: 'var(--outline)',
                  color: 'var(--text)',
                }}
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">{t('tasks.due_date')}</label>
              <input
                type="date"
                value={dueDateStr}
                onChange={(e) => setDueDateStr(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border"
                style={{
                  backgroundColor: 'var(--bg)',
                  borderColor: 'var(--outline)',
                  color: 'var(--text)',
                }}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">{t('tasks.priority')}</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className="w-full px-3 py-2 rounded-xl border"
                style={{
                  backgroundColor: 'var(--bg)',
                  borderColor: 'var(--outline)',
                  color: 'var(--text)',
                }}
              >
                <option value="HIGH">{t('tasks.priority_HIGH')}</option>
                <option value="MEDIUM">{t('tasks.priority_MEDIUM')}</option>
                <option value="LOW">{t('tasks.priority_LOW')}</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">{t('tasks.recurrence')}</label>
              <select
                value={recurrence}
                onChange={(e) => setRecurrence(e.target.value as TaskRecurrence)}
                className="w-full px-3 py-2 rounded-xl border"
                style={{
                  backgroundColor: 'var(--bg)',
                  borderColor: 'var(--outline)',
                  color: 'var(--text)',
                }}
              >
                <option value="NONE">{t('tasks.recurrence_NONE')}</option>
                <option value="DAILY">{t('tasks.recurrence_DAILY')}</option>
                <option value="WEEKLY">{t('tasks.recurrence_WEEKLY')}</option>
                <option value="MONTHLY">{t('tasks.recurrence_MONTHLY')}</option>
              </select>
            </div>
          </div>

          {/* Subtasks editor */}
          <div className="space-y-2 pt-1">
            <label className="block font-semibold">{t('tasks.subtasks')}</label>
            {subtasks.map((sub, idx) => (
              <div key={sub.id} className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border" style={{ borderColor: 'var(--outline-var)' }}>
                <span>{sub.title}</span>
                <button
                  type="button"
                  onClick={() => setSubtasks((prev) => prev.filter((_, i) => i !== idx))}
                  className="text-red-500 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
            <div className="flex items-center gap-2">
              <input
                type="text"
                placeholder={t('tasks.add_subtask')}
                value={newSubtaskTitle}
                onChange={(e) => setNewSubtaskTitle(e.target.value)}
                className="flex-1 px-2.5 py-1.5 rounded-lg border"
                style={{
                  backgroundColor: 'var(--bg)',
                  borderColor: 'var(--outline)',
                  color: 'var(--text)',
                }}
              />
              <button
                type="button"
                onClick={() => {
                  if (!newSubtaskTitle.trim()) return;
                  setSubtasks((prev) => [
                    ...prev,
                    { id: `${Date.now()}-${prev.length}`, title: newSubtaskTitle.trim(), isDone: false },
                  ]);
                  setNewSubtaskTitle('');
                }}
                className="px-3 py-1.5 rounded-lg border font-semibold cursor-pointer"
                style={{ borderColor: 'var(--outline)' }}
              >
                {t('common.add')}
              </button>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditorOpen(false)}
              className="px-4 py-2 rounded-xl border font-medium cursor-pointer"
              style={{ borderColor: 'var(--outline)' }}
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              onClick={() => void handleSaveEditor()}
              className="px-4 py-2 rounded-xl font-semibold cursor-pointer"
              style={{
                backgroundColor: 'var(--primary)',
                color: 'var(--on-primary)',
              }}
            >
              {t('common.save')}
            </button>
          </div>
        </div>
      </ModalDialog>
    </div>
  );
}
