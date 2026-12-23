---
title: Schedule
permalink: /schedule/
nav: 3
---

{::options smart_quotes="lsquo,rsquo,ldquo,rdquo" /}

# Schedule

{% assign plan = site.data.schedule.parts -%}
{% if plan.size > 0 -%}
Each part has one deadline for all of its tasks. The chapters and their tasks come out on the days in the tables, and until the deadline you can solve them in any order.
{% for p in plan %}
## {{ p.part }}{% if p.term %}: {{ p.term }}{% endif %}

* Lectures: {{ p.lectures }}
* Deadline for the tasks: {{ p.deadline }}
{%- for e in p.exams %}
* {% if forloop.first %}Exam{% else %}Another chance to take the exam{% endif %}: {{ e }}
{%- endfor %}

{: .fit }
| Week | Chapter | Published | Lecture |
| --- | --- | --- | --- |
{%- for w in p.weeks %}
{%- assign slug = w.week | prepend: "week" %}{% assign doc = site.documents | where: "slug", slug | first %}
| {{ w.week }} | {% if doc %}{% assign num = doc.title | split: "." | first | append: "." %}[{{ doc.title | remove_first: num | strip }}]({{ doc.url | relative_url }}){% endif %} | {{ w.published }} | {{ w.lecture }} |
{%- endfor %}
{% endfor %}
{%- else -%}
We haven't fixed any dates yet. Once we have, you'll find them here: the days on which the chapters come out, the lectures, the deadline of each part and its exams.

You don't have to wait for this if you'd like to study on your own. The chapters below are finished, and their tasks, tests and benchmarks are all in the repository. A part is planned for eight weeks, so one chapter in a week is a good speed.
{%- endif %}

## The parts

{: .fit }
| Part | Weeks | Subject |
| --- | --- | --- |
{%- for c in site.collections %}{% if c.lang == "en" and c.docs.size > 0 %}
| [{{ c.nav_title }}]({{ c.docs.first.url | relative_url }}) | {{ c.nav_subtitle | remove: "Weeks " }} | {{ c.name }} |
{%- endif %}{% endfor %}

{% assign first_part = site.documents | where: "slug", "week1" %}{% if first_part.size == 0 %}Parts I and II are in [Finnish]({{ '/fi/' | relative_url }}) at the moment. {% endif %}The map on the [front page]({{ '/#in-which-order' | relative_url }}) shows which chapters build on which.
