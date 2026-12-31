---
title: Glossary
permalink: /glossary/
nav: 7
---

{::options smart_quotes="lsquo,rsquo,ldquo,rdquo" /}

# Glossary

This glossary lists the course's main technical terms in English and Finnish for readers who first learned them in the other language. Each entry gives a concise definition and links to the chapter that introduces it in detail. Where no Finnish translation is listed, the English term is standard in Finnish practice as well.

{% assign words = site.data.glossary %}
<div class="glossary-search" role="search">
<input type="search" id="glossary-search" data-filter="#glossary-words" data-count="%n of {{ words.size }} terms" placeholder="Search in English or Finnish" aria-label="Search the glossary in English or Finnish" autocomplete="off" spellcheck="false">
<span class="glossary-count" aria-live="polite">{{ words.size }} terms</span>
</div>

<dl class="glossary" id="glossary-words">
{%- for w in words %}
{%- assign url = w.week | prepend: "/week" | append: "/" %}
<div><dt>{{ w.en }}{% if w.fi != "" %} <span lang="fi">{{ w.fi }}</span>{% endif %}</dt> <dd>{{ w.text | markdownify | remove: "<p>" | remove: "</p>" | strip }} <a href="{{ url | relative_url }}">Week {{ w.week }}</a></dd></div>
{%- endfor %}
</dl>
<p class="glossary-none" hidden>No matching terms.</p>
