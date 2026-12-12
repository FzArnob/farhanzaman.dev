/* Admin behaviour: the Overview's chart and tooltips, and the content editor. No dependencies. */
(function () {
  'use strict';

  var esc = function (value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var fmt = function (n) {
    return Number(n || 0).toLocaleString('en');
  };
  var $ = function (id) {
    return document.getElementById(id);
  };

  /* ============================================================ tooltips */

  // One tooltip for the page. Values lead, labels follow.
  var tip = document.createElement('div');
  tip.className = 'tip';
  tip.hidden = true;
  document.body.appendChild(tip);
  function showTip(x, y, html) {
    tip.innerHTML = html;
    tip.hidden = false;
    var w = tip.offsetWidth;
    var h = tip.offsetHeight;
    var left = x + 14 + w > window.innerWidth - 8 ? x - w - 14 : x + 14;
    var top = y + 14 + h > window.innerHeight - 8 ? y - h - 14 : y + 14;
    tip.style.left = Math.max(8, left) + 'px';
    tip.style.top = Math.max(8, top) + 'px';
  }
  function hideTip() {
    tip.hidden = true;
  }

  // Parts of a segmented bar and cells of the heat grid: name, value and share.
  function markTip(el) {
    var share = el.dataset.s ? '<em>' + esc(el.dataset.s) + '%</em>' : '';
    return '<b>' + esc(el.dataset.tip) + '</b><div>' + fmt(el.dataset.v) + share + '</div>';
  }
  document.addEventListener('pointermove', function (event) {
    var el = event.target.closest && event.target.closest('[data-tip]');
    if (el) showTip(event.clientX, event.clientY, markTip(el));
    else if (!event.target.closest || !event.target.closest('.trend')) hideTip();
  });
  document.addEventListener('focusin', function (event) {
    var el = event.target.closest && event.target.closest('[data-tip]');
    if (!el) return;
    var box = el.getBoundingClientRect();
    showTip(box.left + box.width / 2, box.bottom, markTip(el));
  });
  document.addEventListener('focusout', hideTip);

  // A table row that opens a visit: the whole row is the target.
  document.addEventListener('click', function (event) {
    var row = event.target.closest && event.target.closest('tr.row-link');
    if (row && !event.target.closest('a')) window.location.href = row.dataset.href;
  });

  /* ===================================================== summary build */

  // The first run after an update: one build step after another (each a short
  // POST answered with a little JSON), the progress shown as it goes, and the
  // page loaded once more when it is done. A step starts only when the last
  // one has answered, so the server is never asked for two at once.
  var build = $('build');
  if (build) buildSummaries(build);

  function buildSummaries(box) {
    var fails = 0;
    var show = function (s) {
      var pct = Math.max(0, Math.min(100, Number(s.percent) || 0));
      $('build-bar').style.width = pct + '%';
      $('build-percent').textContent = pct + '%';
      var days = fmt(s.total - s.left) + ' of ' + fmt(s.total) + ' days';
      $('build-text').textContent = s.wiping
        ? 'Clearing the old summaries first…'
        : s.rows_total > 0
          ? fmt(s.rows_done) + ' of ' + fmt(s.rows_total) + ' events summarised · ' + days
          : days + ' summarised';
    };
    var step = function () {
      var body = new URLSearchParams();
      body.set('action', 'build_summaries');
      body.set('csrf', box.dataset.csrf);
      fetch(box.dataset.url, { method: 'POST', body: body, credentials: 'same-origin' })
        .then(function (response) {
          return response.json().then(function (data) {
            if (!response.ok) throw new Error(data && data.error ? data.error : 'HTTP ' + response.status);
            return data;
          });
        })
        .then(function (s) {
          fails = 0;
          show(s);
          if (s.ready) {
            $('build-title').textContent = 'Summaries ready';
            if (box.dataset.reload === '1') window.location.reload();
            else box.hidden = true;
            return;
          }
          // Another admin tab holds the build: look again in a while.
          setTimeout(step, s.busy ? 4000 : 250);
        })
        .catch(function (error) {
          fails++;
          $('build-text').textContent = 'Paused: ' + error.message + (fails < 5 ? ' Trying again…' : ' Reload the page to try again.');
          if (fails < 5) setTimeout(step, 3000 * fails);
        });
    };
    show(JSON.parse(box.dataset.status));
    step();
  }

  /* ============================================================ overview */

  var source = $('overview-data');
  if (source) overview(JSON.parse(source.textContent));

  function overview(data) {
    var t = data.trend;
    spark($('spark'), t.points.slice(-14).map(function (p) { return p.visitors; }));
    var draw = function () {
      trend($('trend'), t);
    };
    draw();
    var timer = 0;
    window.addEventListener('resize', function () {
      clearTimeout(timer);
      timer = setTimeout(draw, 120);
    });
    var toggle = $('trend-toggle');
    toggle.addEventListener('click', function () {
      var table = $('trend-table');
      var showTable = table.hidden;
      table.hidden = !showTable;
      $('trend').hidden = showTable;
      toggle.textContent = showTable ? 'Chart' : 'Table';
      toggle.setAttribute('aria-pressed', String(showTable));
      if (!showTable) draw();
    });
  }

  /** The hero tile's trend line: the last 14 points, no axes. */
  function spark(svg, values) {
    if (!svg || values.length < 2) return;
    var max = Math.max.apply(null, values);
    var min = Math.min.apply(null, values);
    var span = max - min || 1;
    var points = values
      .map(function (v, i) {
        return ((i / (values.length - 1)) * 100).toFixed(1) + ',' + (52 - ((v - min) / span) * 46).toFixed(1);
      })
      .join(' ');
    svg.innerHTML = '<polyline points="' + points + '" fill="none" stroke="var(--s1)" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round"/>';
  }

  /** Three series on one count axis, with a crosshair and one tooltip for all three. */
  function trend(el, t) {
    var points = t.points;
    if (!points.length) {
      el.innerHTML = '<p class="bars-empty">Nothing in this period.</p>';
      return;
    }
    var series = [
      { key: 'prev', name: t.series[2], short: 'Previous', color: 'var(--faint)', ink: 'var(--muted)' },
      { key: 'views', name: t.series[1], short: t.series[1], color: 'var(--s2)', ink: 'var(--soft)' },
      { key: 'visitors', name: t.series[0], short: t.series[0], color: 'var(--s1)', ink: 'var(--soft)' },
    ];
    var hourly = t.unit === 'hour';
    var W = el.clientWidth || 800;
    var H = 270;
    var pad = { l: 44, r: 130, t: 12, b: 28 };
    var max = 1;
    points.forEach(function (p) {
      max = Math.max(max, p.visitors, p.views, p.prev);
    });
    // A round top that divides into four clean ticks.
    var step = Math.pow(10, Math.floor(Math.log10(max / 4)));
    var nice = [1, 2, 2.5, 5, 10].map(function (m) { return m * step; }).filter(function (s) { return s * 4 >= max; })[0] || step * 10;
    var top = Math.max(4, nice * 4);
    var n = points.length;
    var x = function (i) {
      return pad.l + (n < 2 ? (W - pad.l - pad.r) / 2 : (i * (W - pad.l - pad.r)) / (n - 1));
    };
    var y = function (v) {
      return pad.t + (H - pad.t - pad.b) * (1 - v / top);
    };
    var dayLabel = function (p, long) {
      var last = p === points[n - 1];
      if (hourly) return long ? 'Today, ' + p.label + (last ? ' (so far)' : '') : p.label;
      var d = new Date(p.label + 'T00:00');
      var text = d.toLocaleDateString('en-GB', long ? { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' } : { day: 'numeric', month: 'short' });
      // Today is still filling up.
      return long && last ? text + ' (so far)' : text;
    };

    var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" height="' + H + '" role="img" aria-label="' + esc(series[2].name + ', ' + series[1].name + ' and ' + series[0].name) + '">';
    for (var g = 0; g <= 4; g++) {
      var v = (top / 4) * g;
      svg += '<line class="gl" x1="' + pad.l + '" x2="' + (W - pad.r) + '" y1="' + y(v) + '" y2="' + y(v) + '"/>';
      svg += '<text class="ax" x="' + (pad.l - 8) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + fmt(Math.round(v)) + '</text>';
    }
    // About eight dates along the bottom, the last one always.
    var every = Math.max(1, Math.ceil(n / 8));
    points.forEach(function (p, i) {
      if ((i % every === 0 && n - 1 - i >= every / 2) || i === n - 1) {
        svg += '<text class="ax" x="' + x(i) + '" y="' + (H - 8) + '" text-anchor="middle">' + esc(dayLabel(p, false)) + '</text>';
      }
    });
    series.forEach(function (s) {
      var d = points
        .map(function (p, i) {
          return (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(p[s.key]).toFixed(1);
        })
        .join(' ');
      svg += n > 1 ? '<path class="series" d="' + d + '" stroke="' + s.color + '"/>' : '';
    });
    // End labels: value and name, nudged apart (at least 15px) when lines finish close together.
    var last = points[n - 1];
    var ends = series
      .map(function (s) {
        return { s: s, y: y(last[s.key]) };
      })
      .sort(function (a, b) {
        return a.y - b.y;
      });
    for (var k = 1; k < ends.length; k++) if (ends[k].y - ends[k - 1].y < 15) ends[k].y = ends[k - 1].y + 15;
    // Pushed below the baseline (lines ending together near 0): move the stack back up.
    var over = ends[ends.length - 1].y - (H - pad.b - 4);
    if (over > 0) ends.forEach(function (e) { e.y -= over; });
    ends.forEach(function (e) {
      svg += '<text class="endlab" x="' + (x(n - 1) + 10) + '" y="' + (e.y + 4) + '" style="fill:' + e.s.ink + '">' + esc(e.s.short) + ' ' + fmt(last[e.s.key]) + '</text>';
    });
    series.forEach(function (s) {
      if (s.key !== 'prev') svg += '<circle class="dot" r="4.5" cx="' + x(n - 1) + '" cy="' + y(last[s.key]) + '" fill="' + s.color + '"/>';
    });
    svg += '<line class="cross" y1="' + pad.t + '" y2="' + (H - pad.b) + '" x1="0" x2="0" visibility="hidden"/>';
    series.forEach(function (s, i) {
      svg += '<circle class="dot hover-dot" data-i="' + i + '" r="4.5" cx="0" cy="0" fill="' + s.color + '" visibility="hidden"/>';
    });
    svg += '<rect class="hit" x="' + (pad.l - 10) + '" y="0" width="' + (W - pad.l - pad.r + 20) + '" height="' + H + '" fill="transparent"/></svg>';
    el.innerHTML = svg;

    var cross = el.querySelector('.cross');
    var dots = el.querySelectorAll('.hover-dot');
    var hit = el.querySelector('.hit');
    var at = function (clientX) {
      var box = el.getBoundingClientRect();
      var px = ((clientX - box.left) / box.width) * W;
      return Math.max(0, Math.min(n - 1, Math.round(((px - pad.l) / Math.max(1, W - pad.l - pad.r)) * (n - 1))));
    };
    hit.addEventListener('pointermove', function (event) {
      var i = at(event.clientX);
      var p = points[i];
      cross.setAttribute('x1', x(i));
      cross.setAttribute('x2', x(i));
      cross.setAttribute('visibility', 'visible');
      series.forEach(function (s, k) {
        dots[k].setAttribute('cx', x(i));
        dots[k].setAttribute('cy', y(p[s.key]));
        dots[k].setAttribute('visibility', 'visible');
      });
      var rows = series
        .slice()
        .reverse()
        .map(function (s) {
          return '<div><i style="background:' + s.color + '"></i>' + esc(s.name) + '<em>' + fmt(p[s.key]) + '</em></div>';
        })
        .join('');
      showTip(event.clientX, event.clientY, '<b>' + esc(dayLabel(p, true)) + '</b>' + rows);
    });
    hit.addEventListener('pointerleave', function () {
      hideTip();
      cross.setAttribute('visibility', 'hidden');
      dots.forEach(function (dot) {
        dot.setAttribute('visibility', 'hidden');
      });
    });
  }

  /* ============================================================== editor */

  var form = $('editor');
  if (form) editor(form);

  function editor(form) {
    var area = $('json');
    var status = $('status');
    var isList = form.dataset.list === '1';

    var check = function (text) {
      try {
        JSON.parse(text);
        return null;
      } catch (error) {
        return error.message;
      }
    };
    var setStatus = function (text, kind) {
      status.textContent = text;
      status.className = 'status' + (kind ? ' ' + kind : '');
    };

    if (!isList) {
      area.addEventListener('input', function () {
        var problem = check(area.value);
        area.classList.toggle('bad', !!problem);
        setStatus(problem ? 'Invalid JSON: ' + problem : 'Looks good · unsaved', problem ? 'bad' : 'ok');
      });
      tab(area);
      form.addEventListener('submit', function (event) {
        var problem = check(area.value);
        if (problem) {
          event.preventDefault();
          setStatus('Fix the JSON first: ' + problem, 'bad');
        }
      });
      return;
    }

    // ---- list sections: one collapsible editor per item
    var items = [];
    try {
      items = JSON.parse(area.value).map(function (v) { return JSON.stringify(v, null, 2); });
    } catch (error) {
      area.classList.remove('hidden');
      setStatus('This draft is not valid JSON; edit the raw text below.', 'bad');
      return;
    }
    var openIndex = -1;
    var list = $('items');

    var label = function (text, i) {
      try {
        var v = JSON.parse(text);
        if (v && typeof v === 'object') {
          var keys = ['name', 'title', 'org', 'degree', 'label', 'site', 'quote', 'text'];
          for (var k = 0; k < keys.length; k++) if (typeof v[keys[k]] === 'string' && v[keys[k]]) return v[keys[k]];
        }
        return typeof v === 'string' ? v : 'Item ' + (i + 1);
      } catch (error) {
        return 'Item ' + (i + 1) + ' (invalid)';
      }
    };
    var sub = function (text) {
      try {
        var v = JSON.parse(text);
        return [v.group, v.period && v.period.start ? v.period.start + (v.period.end ? '–' + v.period.end : '–now') : '', v.status].filter(Boolean).join(' · ');
      } catch (error) {
        return '';
      }
    };

    function render() {
      list.innerHTML = items
        .map(function (text, i) {
          var bad = !!check(text);
          return (
            '<div class="item' + (i === openIndex ? ' is-open' : '') + (bad ? ' is-bad' : '') + '" data-i="' + i + '">' +
            '<div class="item-head"><b>' + esc(label(text, i)) + '</b><small>' + esc(sub(text)) + '</small>' +
            '<span class="item-tools">' +
            '<button type="button" data-act="up" title="Move up">↑</button>' +
            '<button type="button" data-act="down" title="Move down">↓</button>' +
            '<button type="button" data-act="dup" title="Duplicate">⧉</button>' +
            '<button type="button" data-act="del" class="del" title="Delete">✕</button></span></div>' +
            '<div class="item-body"><textarea class="code" spellcheck="false" rows="' + Math.min(34, text.split('\n').length + 1) + '">' + esc(text) + '</textarea></div></div>'
          );
        })
        .join('');
      list.querySelectorAll('textarea').forEach(function (t) {
        tab(t);
      });
    }

    list.addEventListener('click', function (event) {
      var item = event.target.closest('.item');
      if (!item) return;
      var i = Number(item.dataset.i);
      var act = event.target.dataset.act;
      if (act === 'up' && i > 0) {
        items.splice(i - 1, 0, items.splice(i, 1)[0]);
        openIndex = -1;
      } else if (act === 'down' && i < items.length - 1) {
        items.splice(i + 1, 0, items.splice(i, 1)[0]);
        openIndex = -1;
      } else if (act === 'dup') {
        items.splice(i + 1, 0, items[i]);
        openIndex = i + 1;
      } else if (act === 'del') {
        if (!confirm('Delete "' + label(items[i], i) + '"?')) return;
        items.splice(i, 1);
        openIndex = -1;
      } else if (event.target.closest('.item-head')) {
        openIndex = openIndex === i ? -1 : i;
        render();
        return;
      } else {
        return;
      }
      render();
      setStatus('Unsaved changes', '');
    });

    list.addEventListener('input', function (event) {
      if (event.target.tagName !== 'TEXTAREA') return;
      var item = event.target.closest('.item');
      var i = Number(item.dataset.i);
      items[i] = event.target.value;
      var problem = check(items[i]);
      item.classList.toggle('is-bad', !!problem);
      item.querySelector('.item-head b').textContent = label(items[i], i);
      setStatus(problem ? 'Item ' + (i + 1) + ': ' + problem : 'Looks good · unsaved', problem ? 'bad' : 'ok');
    });

    $('add-item').addEventListener('click', function () {
      var blank = items.length ? blankFrom(JSON.parse(items[0])) : {};
      items.push(JSON.stringify(blank, null, 2));
      openIndex = items.length - 1;
      render();
      setStatus('New item added · unsaved', '');
    });

    form.addEventListener('submit', function (event) {
      for (var i = 0; i < items.length; i++) {
        var problem = check(items[i]);
        if (problem) {
          event.preventDefault();
          openIndex = i;
          render();
          setStatus('Item ' + (i + 1) + ' is not valid JSON: ' + problem, 'bad');
          return;
        }
      }
      area.value = '[' + items.map(function (t) { return JSON.stringify(JSON.parse(t)); }).join(',') + ']';
    });

    render();
  }

  /** The shape of an item with its text emptied: a template for a new one. */
  function blankFrom(value) {
    if (Array.isArray(value)) return [];
    if (value && typeof value === 'object') {
      var out = {};
      Object.keys(value).forEach(function (k) {
        out[k] = blankFrom(value[k]);
      });
      return out;
    }
    if (typeof value === 'string') return '';
    if (typeof value === 'number') return 0;
    if (typeof value === 'boolean') return false;
    return null;
  }

  /** Tab inserts two spaces instead of leaving the box. */
  function tab(area) {
    area.addEventListener('keydown', function (event) {
      if (event.key !== 'Tab') return;
      event.preventDefault();
      var s = area.selectionStart;
      area.value = area.value.slice(0, s) + '  ' + area.value.slice(area.selectionEnd);
      area.selectionStart = area.selectionEnd = s + 2;
      area.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }
})();
