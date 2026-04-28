//let todos = JSON.parse(localStorage.getItem('mytask-todos') || '[]');
let reminders = JSON.parse(localStorage.getItem('mytask-reminders') || '[]');
let currentFilter = 'all';
let pendingReminderId = null;
let reminderTimers = {};
let todos = [];

// ── INIT ──
window.addEventListener('DOMContentLoaded', () => {
  setDate();
  render();
  updateCounts();
  scheduleAllReminders();

  document.getElementById('add-btn').addEventListener('click', addTodo);
  document.getElementById('task-input').addEventListener('keydown', e => {
    if (e.key === 'Enter') addTodo();
  });

  // Set min date for modal
  const today = new Date().toISOString().split('T')[0];
  document.getElementById('modal-date').min = today;
  document.getElementById('modal-date').value = today;
});

function setDate() {
  const opts = { weekday:'long', year:'numeric', month:'short', day:'numeric' };
  document.getElementById('topbar-date').textContent = new Date().toLocaleDateString('en-US', opts);
}

// ── ADD TODO ──
function addTodo() {
  const input = document.getElementById('task-input');
  const text = input.value.trim();

  if (!text) {
    input.focus();
    showToast('⚠️ Please enter a task', 'warn');
    return;
  }

  // ✅ SAVE TO FIREBASE
  if (window.saveTask) {
    window.saveTask(text);
  } else {
    showToast('⚠️ Not connected to Firebase yet', 'warn');
  }

  input.value = '';
  input.focus();
}

// ── TOGGLE ──
function toggleTodo(id) {
  const todo = todos.find(t => t.id === id);
  if (!todo) return;
  todo.completed = !todo.completed;

  if (window.updateTask) {
    window.updateTask(id, { completed: todo.completed });
  }

  if (todo.completed) {
    const taskReminders = reminders.filter(r => r.taskId === id);
    taskReminders.forEach(r => removeReminder(r.id, true));
    reminders = reminders.filter(r => r.taskId !== id);
    showToast('🎉 Task completed! Reminders cleared.');
  }
  saveReminders();
  render();
  updateCounts();
}

// ── DELETE ──
function deleteTodo(id) {
  const el = document.querySelector(`.task-item[data-id="${id}"]`);
  if (el) {
    el.classList.add('removing');
    el.addEventListener('animationend', () => {
      todos = todos.filter(t => t.id !== id);
      reminders = reminders.filter(r => r.taskId !== id);
      saveReminders();
      render();
      renderPanel();
      updateCounts();
      if (reminderTimers[id]) {
        clearTimeout(reminderTimers[id]);
        delete reminderTimers[id];
      }
    }, { once: true });
  }
  if (window.deleteTask) {
    window.deleteTask(id);
  }
  showToast('🗑️ Task deleted');
}

// ── FILTER ──
function setFilter(f) {
  currentFilter = f;
  document.querySelectorAll('.nav-item').forEach(n => {
    n.classList.remove('active');
    if (n.getAttribute('onclick')?.includes(`'${f}'`)) n.classList.add('active');
  });
  document.querySelectorAll('.filter-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.f === f);
  });
  const labels = { all:'All Tasks', active:'Active Tasks', completed:'Completed Tasks', high:'🔥 High Priority', medium:'⚡ Medium Priority', low:'🌿 Low Priority' };
  document.getElementById('topbar-filter-label').textContent = labels[f] || 'All Tasks';
  render();
}

function filterTodos() {
  switch(currentFilter) {
    case 'active':    return todos.filter(t => !t.completed);
    case 'completed': return todos.filter(t => t.completed);
    case 'high':      return todos.filter(t => t.priority === 'high');
    case 'medium':    return todos.filter(t => t.priority === 'medium');
    case 'low':       return todos.filter(t => t.priority === 'low');
    default:          return todos;
  }
}

// ── RENDER ──
function render() {
  const wrapper = document.getElementById('tasks-wrapper');
  const empty   = document.getElementById('empty-state');
  const filtered = filterTodos();

  wrapper.innerHTML = '';

  if (filtered.length === 0) {
    empty.style.display = 'flex';
    wrapper.style.display = 'none';
    return;
  }
  empty.style.display = 'none';
  wrapper.style.display = 'flex';

  filtered.forEach(todo => {
    const li = document.createElement('div');
    li.className = 'task-item' + (todo.completed ? ' completed' : '');
    li.dataset.id = todo.id;
    li.dataset.priority = todo.priority;

    const taskReminders = reminders.filter(r => r.taskId === todo.id);
    const reminderBadges = taskReminders.map(r => {
      const dt = new Date(r.datetime);
      const label = dt.toLocaleDateString('en-US', { month:'short', day:'numeric' }) + ' ' + dt.toLocaleTimeString('en-US', { hour:'2-digit', minute:'2-digit' });
      return `<span class="reminder-badge" title="Click to open reminders" onclick="togglePanel()"><i class="fas fa-bell"></i>${label}</span>`;
    }).join('');

    const pBadge = `<span class="priority-badge ${todo.priority}">${todo.priority}</span>`;

    li.innerHTML = `
      <div class="task-check ${todo.completed ? 'checked' : ''}" onclick="toggleTodo('${todo.id}')"></div>
      <span class="task-text">${escHtml(todo.text)}</span>
      <div class="task-meta">
        ${reminderBadges}
        ${pBadge}
        <div class="task-actions">
          ${!todo.completed ? `<button class="action-btn edit-btn" title="Edit task" onclick="startEdit('${todo.id}')"><i class="fas fa-pen"></i></button>` : ''}
          ${!todo.completed ? `<button class="action-btn reminder-btn" title="Set reminder" onclick="openModal('${todo.id}')"><i class="fas fa-bell"></i></button>` : ''}
          <button class="action-btn danger" title="Delete task" onclick="deleteTodo('${todo.id}')"><i class="fas fa-trash"></i></button>
        </div>
      </div>
    `;
    wrapper.appendChild(li);
  });

  updateItemsLeft();
  updateProgress();
}

function updateItemsLeft() {
  const left = todos.filter(t => !t.completed).length;
  document.getElementById('items-left').textContent = `${left} item${left !== 1 ? 's' : ''} left`;
}

function updateCounts() {
  document.getElementById('all-count').textContent    = todos.length;
  document.getElementById('active-count').textContent = todos.filter(t => !t.completed).length;
  document.getElementById('done-count').textContent   = todos.filter(t => t.completed).length;
  const rc = reminders.length;
  const rcEl = document.getElementById('reminder-count');
  const bcEl = document.getElementById('bell-count');
  rcEl.textContent = rc; rcEl.style.display = rc ? '' : 'none';
  bcEl.textContent = rc; bcEl.style.display = rc ? '' : 'none';
}

function updateProgress() {
  const total = todos.length;
  const done  = todos.filter(t => t.completed).length;
  const pct   = total ? Math.round(done / total * 100) : 0;
  document.getElementById('progress-fill').style.width = pct + '%';
  document.getElementById('progress-text').textContent = pct + '%';
}

// ── CLEAR COMPLETED ──
function clearCompleted() {
  const completedIds = todos.filter(t => t.completed).map(t => t.id);
  completedIds.forEach(id => {
    reminders = reminders.filter(r => r.taskId !== id);
    if (reminderTimers[id]) { clearTimeout(reminderTimers[id]); delete reminderTimers[id]; }
    if (window.deleteTask) window.deleteTask(id);
  });
  todos = todos.filter(t => !t.completed);
  saveReminders();
  render();
  updateCounts();
  renderPanel();
  showToast('🧹 Completed tasks cleared');
}

// ── MODAL ──
function openModal(taskId) {
  pendingReminderId = taskId;
  const todo = todos.find(t => t.id === taskId);
  document.getElementById('modal-task-name').textContent = todo?.text || '';
  const now = new Date();
  now.setMinutes(now.getMinutes() + 10);
  document.getElementById('modal-date').value = now.toISOString().split('T')[0];
  document.getElementById('modal-time').value = now.toTimeString().slice(0,5);
  document.getElementById('modal-overlay').classList.add('open');
}

function closeModal(e) {
  if (e && e.target !== document.getElementById('modal-overlay')) return;
  document.getElementById('modal-overlay').classList.remove('open');
  pendingReminderId = null;
}

function confirmReminder() {
  const date = document.getElementById('modal-date').value;
  const time = document.getElementById('modal-time').value;
  if (!date || !time) { showToast('⚠️ Pick a date and time', 'warn'); return; }
  const datetime = new Date(date + 'T' + time);
  if (datetime <= new Date()) { showToast('⚠️ Pick a future time', 'warn'); return; }

  const reminder = { id: Date.now(), taskId: pendingReminderId, datetime: datetime.toISOString() };
  reminders.push(reminder);
  saveReminders();
  scheduleReminder(reminder);
  renderPanel();
  updateCounts();
  render();
  document.getElementById('modal-overlay').classList.remove('open');
  document.getElementById('reminder-panel').classList.add('open');
  showToast('🔔 Reminder set!');
}

// ── PANEL ──
function togglePanel() {
  document.getElementById('reminder-panel').classList.toggle('open');
  renderPanel();
}

function renderPanel() {
  const body = document.getElementById('panel-body');
  const empty = document.getElementById('panel-empty');

  body.querySelectorAll('.reminder-card').forEach(el => el.remove());

  if (reminders.length === 0) {
    empty.style.display = 'flex';
    return;
  }
  empty.style.display = 'none';

  reminders.slice().sort((a,b) => new Date(a.datetime) - new Date(b.datetime)).forEach(r => {
    const todo = todos.find(t => t.id === r.taskId);
    const dt   = new Date(r.datetime);
    const fired = dt <= new Date();
    const label = dt.toLocaleDateString('en-US', { weekday:'short', month:'short', day:'numeric' }) + ' at ' +
                  dt.toLocaleTimeString('en-US', { hour:'2-digit', minute:'2-digit' });

    const card = document.createElement('div');
    card.className = 'reminder-card' + (fired ? ' fired' : '');
    card.dataset.rid = r.id;
    card.innerHTML = `
      <button class="rc-delete" onclick="removeReminder(${r.id})" title="Delete reminder"><i class="fas fa-xmark"></i></button>
      <div class="rc-task">${escHtml(todo?.text || 'Task deleted')}</div>
      <div class="rc-time"><i class="fas fa-clock"></i>${label}</div>
      ${fired ? '<div class="rc-fired">⚡ Due!</div>' : ''}
    `;
    body.appendChild(card);
  });
}

function removeReminder(rid, silent) {
  const card = document.querySelector(`.reminder-card[data-rid="${rid}"]`);
  if (card) {
    card.classList.add('removing');
    card.addEventListener('animationend', () => card.remove(), { once: true });
  }
  reminders = reminders.filter(r => r.id !== rid);
  saveReminders();
  updateCounts();
  render();
  if (!silent) {
    showToast('🗑️ Reminder removed');
    setTimeout(renderPanel, 300);
  }
}

// ── SCHEDULE ──
function scheduleReminder(r) {
  const ms = new Date(r.datetime) - Date.now();
  if (ms <= 0) return;
  reminderTimers[r.id] = setTimeout(() => {
    fireReminder(r);
  }, ms);
}

function scheduleAllReminders() {
  reminders.forEach(r => scheduleReminder(r));
}

function fireReminder(r) {
  const todo = todos.find(t => t.id === r.taskId);
  if (!todo || todo.completed) return;
  const bell = document.getElementById('bell-icon');
  bell.classList.add('ringing');
  setTimeout(() => bell.classList.remove('ringing'), 800);
  showToast(`🔔 Reminder: ${todo.text}`, 'reminder', 6000);
  document.getElementById('reminder-panel').classList.add('open');
  renderPanel();
  const card = document.querySelector(`.reminder-card[data-rid="${r.id}"]`);
  if (card) { card.classList.add('fired'); card.innerHTML += '<div class="rc-fired">⚡ Due!</div>'; }
}

// ── EDIT ──
function startEdit(id) {
  const todo = todos.find(t => t.id === id);
  if (!todo) return;

  const li = document.querySelector(`.task-item[data-id="${id}"]`);
  if (!li) return;

  const textEl = li.querySelector('.task-text');
  const actionsEl = li.querySelector('.task-actions');
  const checkEl = li.querySelector('.task-check');

  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'task-edit-input';
  input.value = todo.text;
  input.setAttribute('data-edit-id', id);
  textEl.replaceWith(input);
  input.focus();
  input.select();

  actionsEl.innerHTML = `
    <button class="action-btn save-edit-btn" title="Save" onclick="saveEdit('${id}')"><i class="fas fa-check"></i></button>
    <button class="action-btn cancel-edit-btn" title="Cancel" onclick="cancelEdit()"><i class="fas fa-xmark"></i></button>
  `;
  actionsEl.style.opacity = '1';
  checkEl.style.pointerEvents = 'none';

  input.addEventListener('keydown', e => {
    if (e.key === 'Enter') saveEdit(id);
    if (e.key === 'Escape') cancelEdit();
  });
}

function saveEdit(id) {
  const input = document.querySelector(`.task-edit-input[data-edit-id="${id}"]`);
  if (!input) return;
  const newText = input.value.trim();
  if (!newText) { showToast('⚠️ Task text cannot be empty', 'warn'); input.focus(); return; }
  const todo = todos.find(t => t.id === id);
  if (!todo) return;
  todo.text = newText;
  if (window.updateTask) {
    window.updateTask(id, { text: newText });
  }
  render();
  showToast('✏️ Task updated');
}

function cancelEdit() {
  render();
}

// ── SAVE REMINDERS (reminders stay local, tasks go to Firestore) ──
function saveReminders() {
  localStorage.setItem('mytask-reminders', JSON.stringify(reminders));
}

// ── TOAST ──
function showToast(msg, type, duration = 2500) {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.innerHTML = msg;
  container.appendChild(toast);
  setTimeout(() => {
    toast.classList.add('out');
    toast.addEventListener('animationend', () => toast.remove(), { once: true });
  }, duration);
}

// ── UTILS ──
function escHtml(str) {
  return str.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}
