# WAID

What Am I Doing? A Flask Blueprint that times the first active task. Public demo only. An email selects a list and provides no authentication. Use fictional data.

[Read my notes](https://merlindigital.net/projects/waid)

## Run locally

```sh
python -m pip install -r requirements.txt pytest
python demo.py
```

Open http://127.0.0.1:5000/waid/. The local database is excluded from Git.

## Tests

```sh
python -m pytest -q test_project.py
```

The portfolio pins this repository to a reviewed commit. Changes here are tested independently before integration.
