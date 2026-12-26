# Local preview of the course site with the same Jekyll, kramdown, Rouge and
# plugin versions that GitHub Pages uses (the github-pages gem pins them).
#
#   docker compose up
#   open http://localhost:4000/tira-2026/
#
# Without Compose:
#   docker build -t tira-site .
#   docker run --rm -it -p 4000:4000 -p 35729:35729 -v "$PWD":/site:ro tira-site
FROM ruby:3.3-slim-bookworm

# Compilers for the gems with native extensions (nokogiri, commonmarker, ffi, ...).
# libssl-dev: the openssl gem (needed by jekyll-remote-theme) is compiled
# when the image's Ruby bundles a different openssl version than Gemfile.lock.
RUN apt-get update \
 && apt-get install -y --no-install-recommends build-essential git libssl-dev \
 && rm -rf /var/lib/apt/lists/* \
 && useradd --uid 1000 --home-dir /tmp --no-create-home --shell /usr/sbin/nologin jekyll

# Jekyll reads the Markdown as UTF-8 only when the locale says so; with the
# image's default POSIX locale the build fails on the first "ä".
ENV LANG=C.UTF-8 \
    LC_ALL=C.UTF-8 \
    HOME=/tmp \
    JEKYLL_ENV=development

WORKDIR /site
COPY Gemfile Gemfile.lock ./
RUN bundle install --jobs 4 \
 && rm -rf /usr/local/bundle/cache \
 && chmod -R a+rX /usr/local/bundle \
 && printf 'cache_dir: /tmp/.jekyll-cache\nsass:\n  cache_location: /tmp/.sass-cache\n' > /etc/jekyll-docker.yml

USER jekyll
EXPOSE 4000 35729

# The site is mounted read-only at /site. All build and cache files go to /tmp so
# nothing is written into the working copy.
CMD ["bundle", "exec", "jekyll", "serve", "--host", "0.0.0.0", "--port", "4000", "--livereload", "--config", "_config.yml,/etc/jekyll-docker.yml", "--destination", "/tmp/_site"]
