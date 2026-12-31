---
title: Schedule
permalink: /schedule/
nav: 3
---

{::options smart_quotes="lsquo,rsquo,ldquo,rdquo" /}

# Schedule

{% assign plan = site.data.schedule.parts -%}
{% if plan.size > 0 -%}
All tasks within a part share a single deadline. Chapters and tasks are released on the dates listed below, and until the deadline you may solve them in any order.
{% for p in plan %}
## {{ p.part }}{% if p.term %}: {{ p.term }}{% endif %}

* Lectures: {{ p.lectures }}
* Task deadline: {{ p.deadline }}
{%- for e in p.exams %}
* {% if forloop.first %}Exam{% else %}Resit exam{% endif %}: {{ e }}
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
No fixed term dates have been set yet. Once a teaching run is scheduled, this page will list chapter release dates, lecture times, task deadlines, and exam dates for each part.

You can already work through the course independently. All 57 chapters across the seven parts are complete, and their tasks, test suites, and benchmarks are in the repository. Each core part is designed for eight weeks (Part VI adds an optional ninth chapter in week 49, and Part VII covers weeks 50–57), so one chapter per week is a natural pace.
{%- endif %}

## The parts

{: .fit }
| Part | Weeks | Subject |
| --- | --- | --- |
{%- for c in site.collections %}{% if c.lang == "en" and c.docs.size > 0 %}
| [{{ c.nav_title }}]({{ c.docs.first.url | relative_url }}) | {{ c.nav_subtitle | remove: "Weeks " }} | {{ c.name }} |
{%- endif %}{% endfor %}

The dependency map on the [front page]({{ '/#in-which-order' | relative_url }}) shows which chapters build on which.
