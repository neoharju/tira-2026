---
title: Glossary
permalink: /glossary/
nav: 7
---

{::options smart_quotes="lsquo,rsquo,ldquo,rdquo" /}

# Glossary

These are the important words of the course in English and in Finnish, for everyone who learned them in the other language. Each word has a short explanation and a link to the chapter that says more about it. If a word has no Finnish translation here, you can just use the English one.

{% assign words = site.data.glossary %}
<div class="glossary-search" role="search">
<input type="search" id="glossary-search" data-filter="#glossary-words" data-count="%n of {{ words.size }} words" placeholder="Search in English or Finnish" aria-label="Search the glossary in English or Finnish" autocomplete="off" spellcheck="false">
<span class="glossary-count" aria-live="polite">{{ words.size }} words</span>
</div>

<dl class="glossary" id="glossary-words">
{%- for w in words %}
{%- assign url = w.week | prepend: "/week" | append: "/" %}
<div><dt>{{ w.en }}{% if w.fi != "" %} <span lang="fi">{{ w.fi }}</span>{% endif %}</dt> <dd>{{ w.text | markdownify | remove: "<p>" | remove: "</p>" | strip }} <a href="{{ url | relative_url }}">Week {{ w.week }}</a></dd></div>
{%- endfor %}
</dl>
<p class="glossary-none" hidden>No word fits your search.</p>
