/* Admin behaviour: the Insights charts and the content editor. No dependencies. */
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

  /* ============================================================ insights */

  var source = $('insights-data');
  if (source) insights(JSON.parse(source.textContent));

  function insights(payload) {
    var d = payload.data;
    var names = payload.names || {};
    var period = payload.days === 1 ? 'yesterday' : 'previous ' + payload.days + ' days';

    // ---- headline numbers, each against the previous window
    var tiles = [
      ['Visitors', d.kpis.visitors],
      ['Page views', d.kpis.views],
      ['Pages per visitor', d.kpis.depth],
      ['SyncBot questions', d.kpis.questions],
      ['Messages', d.kpis.messages],
    ];
    $('kpis').innerHTML = tiles
      .map(function (t) {
        var now = Number(t[1][0]);
        var before = Number(t[1][1]);
        var delta;
        if (!before && !now) delta = 'no change';
        else if (!before) delta = 'new';
        else {
          var pct = Math.round(((now - before) / before) * 100);
          delta = (pct > 0 ? '▲ +' : pct < 0 ? '▼ ' : '') + pct + '%';
        }
        return (
          '<div class="kpi"><span>' + esc(t[0]) + '</span><b>' + fmt(now) + '</b><small><i>' + esc(delta) + '</i> vs ' + esc(period) + '</small></div>'
        );
      })
      .join('');

    trend($('trend'), $('trend-legend'), d.daily);

    bars($('pages'), d.pages.map(pretty));
    bars(
      $('projects'),
      d.projects.map(function (r) {
        return { label: names[r.label] || r.label, value: r.value };
      })
    );

    $('home-visits').textContent = fmt(d.sections.visits) + ' home visits';
    bars(
      $('sections'),
      d.sections.steps.map(function (r) {
        return { label: title(r.label), value: r.value, note: r.share + '%' };
      }),
      { keepZero: true }
    );
    bars($('scroll'), d.scroll, { keepZero: true, ordinal: true });
    bars($('time'), d.time, { keepZero: true, ordinal: true });

    var kinds = d.agent.kinds;
    var total = kinds.ASK + kinds.WEB + kinds.FOLLOWUP;
    $('agent-total').textContent = fmt(total) + ' questions';
    $('agent-kinds').innerHTML = [
      ['Asked', kinds.ASK],
      ['With web search', kinds.WEB],
      ['Follow-ups', kinds.FOLLOWUP],
    ]
      .map(function (k) {
        return '<div><b>' + fmt(k[1]) + '</b><span>' + esc(k[0]) + '</span></div>';
      })
      .join('');
    $('questions').innerHTML = d.agent.questions.length
      ? d.agent.questions
          .map(function (q) {
            return '<li><span><small>' + esc(q.kind) + '</small>' + esc(q.label) + '</span><em>' + fmt(q.value) + '×</em></li>';
          })
          .join('')
      : '<li class="muted">No questions in this period.</li>';
    bars(
      $('models'),
      d.agent.models.map(function (r) {
        return { label: r.label.replace('groq:', '').replace(/^auto$/, 'Auto'), value: r.value };
      })
    );
    bars($('agent-actions'), d.agent.actions.map(pretty));
    themes($('themes'), d.themes);

    bars($('ctas'), d.ctas.map(pretty));
    bars($('referrers'), d.referrers);
    bars($('countries'), d.countries);
    bars($('cities'), d.cities);
    bars($('devices'), d.devices);
    bars($('browsers'), d.browsers);
    bars($('systems'), d.systems);

    $('recent').querySelector('tbody').innerHTML = d.recent.length
      ? d.recent
          .map(function (r) {
            return (
              '<tr><td>' + esc(when(r.at)) + '</td><td>' + esc(r.visitor) + '</td><td><span class="tag">' + esc(r.page) + '</span></td><td>' +
              esc(title(r.feature) + ' · ' + title(r.activity)) + '</td><td title="' + esc(r.action) + '">' + esc(names[r.action] || r.action) +
              '</td><td>' + esc([r.country, r.device, r.browser].filter(Boolean).join(' · ')) + '</td></tr>'
            );
          })
          .join('')
      : '<tr><td colspan="6" class="muted">Nothing yet in this period.</td></tr>';
  }

  function title(tag) {
    var s = String(tag || '').replace(/_/g, ' ').toLowerCase();
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
  function pretty(r) {
    return { label: title(r.label), value: r.value };
  }
  function when(at) {
    var t = new Date(String(at).replace(' ', 'T'));
    var s = (Date.now() - t.getTime()) / 1000;
    if (s < 60) return 'just now';
    if (s < 3600) return Math.floor(s / 60) + 'm ago';
    if (s < 86400) return Math.floor(s / 3600) + 'h ago';
    return t.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + ' ' + t.toTimeString().slice(0, 5);
  }

  /** Horizontal bars: label and value as text, the bar as the mark. */
  function bars(el, rows, opts) {
    opts = opts || {};
    if (!el) return;
    rows = (rows || []).filter(function (r) {
      return opts.keepZero || Number(r.value) > 0;
    });
    if (!rows.length) {
      el.innerHTML = '<div class="bars-empty">No data in this period.</div>';
      return;
    }
    var max = Math.max.apply(null, rows.map(function (r) { return Number(r.value); })) || 1;
    var ramp = ['var(--o1)', 'var(--o2)', 'var(--o3)', 'var(--o4)', 'var(--o4)'];
    el.innerHTML = rows
      .map(function (r, i) {
        var v = Number(r.value);
        var color = opts.ordinal ? ramp[Math.min(i, ramp.length - 1)] : 'var(--s1)';
        return (
          '<div class="bar' + (v === 0 ? ' is-zero' : '') + '" title="' + esc(r.label) + ': ' + fmt(v) + (r.note ? ' (' + esc(r.note) + ')' : '') + '">' +
          '<span class="bar-label">' + esc(r.label) + '</span>' +
          '<span class="bar-value">' + fmt(v) + (r.note ? '<small>' + esc(r.note) + '</small>' : '') + '</span>' +
          '<div class="bar-track"><div class="bar-fill" style="width:' + (v ? Math.max(2, (100 * v) / max) : 0) + '%;background:' + color + '"></div></div></div>'
        );
      })
      .join('');
  }

  /** Share of switches per look: one bar split three ways, each part labelled. */
  function themes(el, rows) {
    var total = rows.reduce(function (s, r) { return s + Number(r.value); }, 0);
    if (!total) {
      el.outerHTML = '<div class="bars-empty">Nobody switched looks in this period.</div>';
      return;
    }
    var colors = ['var(--s1)', 'var(--s2)', 'var(--s3)'];
    el.innerHTML = rows
      .map(function (r, i) {
        var share = (100 * Number(r.value)) / total;
        return share
          ? '<div style="flex:' + share + ';background:' + colors[i] + '" title="' + esc(r.label) + ': ' + fmt(r.value) + '">' + (share > 14 ? esc(r.label) + ' ' + Math.round(share) + '%' : '') + '</div>'
          : '';
      })
      .join('');
  }

  /** Two series on one count axis, with a crosshair and a tooltip. */
  function trend(el, legendEl, days) {
    var series = [
      { key: 'visitors', name: 'Visitors', color: 'var(--s1)' },
      { key: 'views', name: 'Page views', color: 'var(--s2)' },
    ];
    legendEl.innerHTML = series
      .map(function (s) {
        return '<span><i style="background:' + s.color + '"></i>' + esc(s.name) + '</span>';
      })
      .join('');

    var W = el.clientWidth || 800;
    var H = el.clientHeight || 260;
    var pad = { l: 40, r: 86, t: 12, b: 26 };
    var max = 1;
    days.forEach(function (d) {
      max = Math.max(max, d.visitors, d.views);
    });
    // A round top that divides into four clean ticks.
    var top = 4;
    while (top < max) top = top < 20 ? top + 4 : top < 100 ? top + 20 : Math.ceil(top * 1.25 / 100) * 100;
    var x = function (i) {
      return pad.l + (days.length < 2 ? 0 : (i * (W - pad.l - pad.r)) / (days.length - 1));
    };
    var y = function (v) {
      return pad.t + (H - pad.t - pad.b) * (1 - v / top);
    };

    var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Visitors and page views per day">';
    for (var g = 0; g <= 4; g++) {
      var v = (top / 4) * g;
      svg += '<line class="grid-line" x1="' + pad.l + '" x2="' + (W - pad.r) + '" y1="' + y(v) + '" y2="' + y(v) + '"/>';
      svg += '<text class="axis-text" x="' + (pad.l - 8) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + fmt(Math.round(v)) + '</text>';
    }
    var every = Math.max(1, Math.ceil(days.length / 8));
    days.forEach(function (d, i) {
      if (i % every === 0 || i === days.length - 1) {
        var label = d.day.length > 10 ? d.day.slice(11) : new Date(d.day + 'T00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
        svg += '<text class="axis-text" x="' + x(i) + '" y="' + (H - 6) + '" text-anchor="middle">' + label + '</text>';
      }
    });
    // End labels: nudged apart when the two lines finish close together.
    var last = days[days.length - 1];
    var ends = series.map(function (s) {
      return last ? y(last[s.key]) + 4 : 0;
    });
    if (Math.abs(ends[0] - ends[1]) < 15) {
      var mid = (ends[0] + ends[1]) / 2;
      var upFirst = last && last[series[0].key] >= last[series[1].key];
      ends[0] = mid + (upFirst ? -8 : 8);
      ends[1] = mid + (upFirst ? 8 : -8);
    }
    series.forEach(function (s, k) {
      var path = days
        .map(function (d, i) {
          return (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(d[s.key]).toFixed(1);
        })
        .join(' ');
      svg += '<path class="series" d="' + path + '" stroke="' + s.color + '"/>';
      if (last) svg += '<text class="end-label" x="' + (x(days.length - 1) + 8) + '" y="' + ends[k] + '">' + esc(s.name) + '</text>';
    });
    svg += '<line class="cross" id="cross" y1="' + pad.t + '" y2="' + (H - pad.b) + '" x1="-10" x2="-10"/>';
    series.forEach(function (s, k) {
      svg += '<circle class="dot" id="dot' + k + '" r="4.5" cx="-10" cy="-10" fill="' + s.color + '"/>';
    });
    svg += '<rect x="' + pad.l + '" y="0" width="' + (W - pad.l - pad.r) + '" height="' + H + '" fill="transparent" id="hit"/></svg>';
    el.innerHTML = svg + '<div class="tip hidden" id="tip"></div>';

    var tip = $('tip');
    $('hit').addEventListener('mousemove', function (event) {
      var box = el.getBoundingClientRect();
      var px = ((event.clientX - box.left) / box.width) * W;
      var i = Math.round(((px - pad.l) / (W - pad.l - pad.r)) * (days.length - 1));
      i = Math.max(0, Math.min(days.length - 1, i));
      var d = days[i];
      $('cross').setAttribute('x1', x(i));
      $('cross').setAttribute('x2', x(i));
      series.forEach(function (s, k) {
        $('dot' + k).setAttribute('cx', x(i));
        $('dot' + k).setAttribute('cy', y(d[s.key]));
      });
      tip.innerHTML =
        '<b>' + (d.day.length > 10 ? 'Today ' + d.day.slice(11) : new Date(d.day + 'T00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })) + '</b>' +
        series.map(function (s) { return '<div><i style="background:' + s.color + '"></i>' + esc(s.name) + '<em>' + fmt(d[s.key]) + '</em></div>'; }).join('');
      tip.classList.remove('hidden');
      var left = (x(i) / W) * box.width + 14;
      if (left + 170 > box.width) left -= 190;
      tip.style.left = left + 'px';
      tip.style.top = '10px';
    });
    $('hit').addEventListener('mouseleave', function () {
      tip.classList.add('hidden');
      $('cross').setAttribute('x1', -10);
      $('cross').setAttribute('x2', -10);
      [0, 1].forEach(function (k) {
        $('dot' + k).setAttribute('cx', -10);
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
