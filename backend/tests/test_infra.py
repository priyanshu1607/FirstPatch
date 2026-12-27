import pytest
from sqlalchemy.dialects import postgresql

from app.database import issues_by_language
from app.worker import ping


@pytest.mark.parametrize("lang", ["C++", "C#", "Python", "O'Caml"])
def test_query_binding(lang):
    dialect = postgresql.dialect()
    query = issues_by_language(lang).compile(dialect=dialect)
    assert str(query) == str(issues_by_language("TypeScript").compile(dialect=dialect))
    assert lang not in str(query)
    assert list(query.params.values()) == [lang, 10]


def test_task():
    assert ping.run() == "pong"
