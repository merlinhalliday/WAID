import importlib.util
from pathlib import Path
from flask import Flask

def test_board(tmp_path):
    spec = importlib.util.spec_from_file_location("board", Path(__file__).with_name("__init__.py"))
    board = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(board)
    board.database = tmp_path / "test.sqlite"
    app = Flask(__name__)
    app.secret_key = 'test only'
    app.register_blueprint(board.waid)
    client = app.test_client()
    headers = {"X-WAID":"1"}
    assert client.get('/waid/tasks').status_code == 401
    email = 'sample@example.org'
    assert client.post('/waid/open', json={'email':email}, headers=headers).status_code == 204
    tasks = [dict(name='Code', detail='', days={'2026-01-01':24}, done=False)]
    change = dict(version=0, email=email, tasks=tasks)
    assert client.put('/waid/tasks', json=change, headers=headers).status_code == 200
    assert client.put('/waid/tasks', json=change, headers=headers).status_code == 409
    assert client.get('/waid/tasks').json == dict(tasks=tasks, version=1)

    # A delayed save from a previous list must never replace the newly opened one.
    other = 'another@example.org'
    assert client.post('/waid/open', json={'email':other}, headers=headers).status_code == 204
    assert client.put('/waid/tasks', json=change, headers=headers).status_code == 409
    assert client.get('/waid/tasks').json == dict(tasks=[], version=0)

    # Reopen the first list after closing the session and check persistence.
    assert client.post('/waid/close', json={}, headers=headers).status_code == 204
    assert client.get('/waid/tasks').status_code == 401
    assert client.post('/waid/open', json={'email':email.upper()}, headers=headers).status_code == 204
    assert client.get('/waid/tasks').json == dict(tasks=tasks, version=1)
