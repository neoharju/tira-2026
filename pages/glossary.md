---
title: Glossary
permalink: /glossary/
nav: 7
---

{::options smart_quotes="lsquo,rsquo,ldquo,rdquo" /}

# Glossary

These are the important words of the course in English and in Finnish, for everyone who learned them in the other language. Each word has a short explanation and a link to the chapter that says more about it. Where there's no Finnish word, people in Finland use the English one.

{% assign words = site.data.glossary %}
{%- assign has_part_1 = site.documents | where: "slug", "week1" | size -%}
{%- assign has_part_2 = site.documents | where: "slug", "week9" | size -%}
<div class="glossary-search" role="search">
<input type="search" id="glossary-search" data-filter="#glossary-words" data-count="%n of {{ words.size }} words" placeholder="Search in English or Finnish" aria-label="Search the glossary in English or Finnish" autocomplete="off" spellcheck="false">
<span class="glossary-count" aria-live="polite">{{ words.size }} words</span>
</div>

<dl class="glossary" id="glossary-words">
{%- for w in words %}
{%- assign english = 1 %}{% if w.week < 9 %}{% assign english = has_part_1 %}{% elsif w.week < 17 %}{% assign english = has_part_2 %}{% endif %}
{%- if english > 0 %}{% assign url = w.week | prepend: "/week" | append: "/" %}{% assign note = "" %}{% else %}{% assign url = w.week | prepend: "/osa" | append: "/" %}{% assign note = " (in Finnish)" %}{% endif %}
<div><dt>{{ w.en }}{% if w.fi != "" %} <span lang="fi">{{ w.fi }}</span>{% endif %}</dt><dd>{{ w.text | markdownify | remove: "<p>" | remove: "</p>" | strip }} <a href="{{ url | relative_url }}">Week {{ w.week }}{{ note }}</a></dd></div>
{%- endfor %}
</dl>
<p class="glossary-none" hidden>No word fits your search.</p>
