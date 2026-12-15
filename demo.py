import secrets
from flask import Flask
from __init__ import waid

app = Flask(__name__)
app.secret_key = secrets.token_hex(32)
app.register_blueprint(waid)
app.run()
