const select = selector => document.querySelector(selector);
const error = select('#error');
const editor = select('#editor');
const tabs = document.querySelectorAll('nav button');
const list = select('#list');
const timer = select('#timer');
let tasks = [];
let version = 0;
let editing = null;
let tab = 'Active';
let started = 0;
let saving = Promise.resolve();
let failed = false;
let dragged;

async function request(path, data, method = 'POST') {
    const body = JSON.stringify(data);
    const response = await fetch(path, {
        method, headers:{'Content-Type':'application/json', 'X-WAID':'1'},
        body, keepalive: method === 'PUT' && body.length < 16000
    });
    if (response.status === 409) throw Error('The list changed in another window. Reload to see the latest version.');
    if (!response.ok) throw Error('Could not save or open this list. Check the address and connection, then reload.');
    if (response.status !== 204) return response.json();
}

function showError(problem) {
    error.textContent = problem.message;
}

function save() {
    const snapshot = structuredClone(tasks);
    saving = saving.then(async () => {
        if (failed) return;
        const result = await request('tasks', {email: select('#email').textContent, version, tasks:snapshot}, 'PUT');
        version = result.version;
    }).catch(problem => {
        failed = true;
        started = 0;
        showError(problem);
        document.querySelectorAll('main button').forEach(button => button.disabled = true);
    });
}

function duration(seconds) {
    const parts = [Math.floor(seconds/3600), Math.floor(seconds/60)%60, seconds%60];
    return parts.map(n => String(n).padStart(2,'0')).join(':');
}

function total(task) {
    return Object.values(task.days).reduce((sum, seconds) => sum + seconds, 0);
}

function current() {
    return tasks.find(task => !task.done);
}

function accountTime() {
    if (!started) return;
    const task = current();
    const now = Date.now();
    let seconds = Math.floor((now - started) / 1000);
    while (seconds > 0) {
        const day = new Date(started);
        const key = day.toLocaleDateString('sv-SE');
        const midnight = day.setHours(24,0,0,0);
        const part = Math.min(seconds, Math.ceil((midnight - started) / 1000));
        task.days[key] = (task.days[key] || 0) + part;
        seconds -= part;
        started += part * 1000;
    }
}

function change(action) {
    accountTime();
    action();
    if (!current()) started = 0;
    if (editing && !tasks.includes(editing)) resetEditor();
    save();
    render();
}

function element(tag, text) {
    const node = document.createElement(tag);
    node.textContent = text;
    return node;
}

function button(label, action) {
    const control = element('button', label);
    control.onclick = action;
    return control;
}

function rowFor(task, seconds) {
    const row = document.createElement('div');
    row.className = 'task';
    const name = element('div', task.name);
    name.className = 'name';
    name.append(element('small', task.detail));
    row.append(name, element('time', duration(seconds)));
    return row;
}

function summary() {
    const dates = new Set(tasks.flatMap(task => Object.keys(task.days)));
    if (!dates.size) list.textContent = 'Start the timer to record time here.';
    for (const date of [...dates].sort().reverse()) {
        let seconds = 0;
        const group = document.createElement('details');
        group.open = !list.children.length;
        for (const task of tasks) {
            if (!task.days[date]) continue;
            seconds += task.days[date];
            group.append(rowFor(task,task.days[date]));
        }
        group.prepend(element('summary', date + ' Â· ' + duration(seconds)));
        list.append(group);
    }
}

function resetEditor() {
    editing = null;
    editor.reset();
    editor.querySelector('button').textContent = 'Add task';
    select('#cancel').hidden = true;
}

function move(task, index) {
    change(() => {
        tasks.splice(tasks.indexOf(task),1);
        tasks.splice(index,0,task);
    });
}

function render() {
    list.replaceChildren();
    const first = current();
    select('#state').textContent = started ? 'Working' : 'Paused';
    select('#focus').textContent = first?.name || 'Add a task to start';
    select('#time').textContent = duration(first ? total(first) : 0);
    timer.disabled = !first || failed;
    timer.textContent = started ? 'Pause' : 'Start';
    editor.hidden = tab !== 'Active';
    if (tab === 'Summary') return summary();
    for (const task of tasks.filter(item => item.done === (tab === 'Completed'))) {
        const row = rowFor(task, total(task));
        if (!task.done) {
            row.draggable = true;
            row.ondragstart = event => {
                dragged = task;
                event.dataTransfer.setData('text/plain','task');
            };
            row.ondragend = () => dragged = null;
            row.ondragover = event => event.preventDefault();
            row.ondrop = event => {
                event.preventDefault();
                if (dragged && dragged !== task) move(dragged,tasks.indexOf(task));
            };
            if (task !== first) {
                const up = button('â†‘', () => move(task,0));
                up.setAttribute('aria-label','Prioritise ' + task.name);
                row.append(up);
            }
            row.append(button('Edit', () => {
                editing = task;
                editor.elements[0].value = task.name;
                editor.elements[1].value = task.detail;
                editor.elements[0].focus();
                editor.querySelector('button').textContent = 'Save';
                select('#cancel').hidden = false;
            }));
        }
        row.append(button(task.done ? 'Restore' : 'Done', () => change(() => {
            task.done = !task.done;
            if (editing === task) resetEditor();
        })));
        row.append(button('Delete', () => {
            if (confirm('Delete this task and its recorded time?')) change(() => tasks.splice(tasks.indexOf(task),1));
        }));
        list.append(row);
    }
    if (!list.children.length) list.textContent = tab === 'Active' ? 'No active tasks yet.' : 'No completed tasks yet.';
}

async function openBoard() {
    const board = await request('tasks', undefined, 'GET');
    version = board.version;
    tasks = board.tasks;
    render();
    select('nav').hidden = false;
    for (const control of tabs) {
        control.onclick = () => {
            tab = control.textContent;
            tabs.forEach(other => other.setAttribute('aria-pressed',other === control));
            resetEditor();
            render();
        };
    }
    select('#cancel').onclick = resetEditor;
    editor.onsubmit = event => {
        event.preventDefault();
        const name = editor.elements[0].value.trim();
        const detail = editor.elements[1].value.trim();
        if (!name) return;
        change(() => {
            if (editing) Object.assign(editing, {name, detail});
            else tasks.push({name, detail, done:false, days:{}});
            resetEditor();
        });
    };
    timer.onclick = () => {
        accountTime();
        started = started ? 0 : Date.now();
        save();
        render();
    };
    setInterval(() => {
        if (!started) return;
        accountTime();
        const seconds = total(current());
        select('#time').textContent = duration(seconds);
        if (tab === 'Active') select('.task time').textContent = duration(seconds);
    },1000);
    setInterval(() => {
        if (!started) return;
        accountTime();
        save();
        if (tab === 'Summary') {
            const opened = [...list.querySelectorAll('details')].map(group => group.open);
            render();
            list.querySelectorAll('details').forEach((group, i) => group.open = opened[i] ?? true);
        }
    },5000);
    window.addEventListener('pagehide', () => {
        if (started) {
            accountTime();
            started = 0;
            save();
            render();
        }
    });
}

if (editor) {
    select('#close').onclick = async () => {
        if (started) {
            accountTime();
            started = 0;
            save();
        }
        await saving;
        request('close', {}).then(() => location.reload()).catch(showError);
    };
    openBoard().catch(showError);
} else {
    select('#open').onsubmit = event => {
        event.preventDefault();
        request('open', {email:event.target.elements[0].value}).then(() => location.reload()).catch(showError);
    };
}
