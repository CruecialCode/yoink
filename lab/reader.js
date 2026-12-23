// Read only the published records. A visitor's choice stays in this page.
const byId = id => document.getElementById(id)
const { skill, start } = document.documentElement.dataset
const task = byId('task')
const pair = byId('pair')
const control = byId('control')
const label = model => ({ 'gemini-4-carbon': 'Gemini', 'gpt-6.3-astra': 'Astra' })[model] || model
const recorded = fetch('results.json').then(json)
let reading = 0

function json(response) {
  if (!response.ok) throw Error('Study unavailable')
  return response.json()
}

function element(tag, text) {
  const node = document.createElement(tag)
  if (text !== undefined) node.textContent = text
  return node
}

// Format the notation used in these records. No HTML from a reply enters the DOM.
function typeset(text) {
  const symbols = {dots: '…', ldots: '…', le: '≤', in: '∈', pm: '±', to: '→'}
  return text.replace(/\\\(([^\n]+?)\\\)|\$([^$\n]+)\$/g, (_, a, b) =>
    (a || b).replace(/\\text\{([^}]+)\}/g, '$1').replace(/_\{([^}]+)\}/g, '_$1')
      .replace(/\\(ldots|dots|le|in|pm|to)(?![a-z])/gi, (_, op) => symbols[op])
      .replace(/\\([{} ])/g, '$1').replaceAll('\\;', ' '))
}

function inline(node, text) {
  const parts = text.replace(/^([ \t]*)[-*] /gm, '$1• ').split(/(\*\*[^*\n]+\*\*|`[^`\n]+`|^#{1,5} .+$|\*[^*\s][^*\n]*\*)/gm)
  for (const [i, part] of parts.entries()) {
    if (i % 2 === 0) node.append(part)
    else if (part.startsWith('`')) node.append(element('code', part.slice(1, -1)))
    else if (part.startsWith('*') && !part.startsWith('**')) node.append(element('em', part.slice(1, -1)))
    else node.append(element('strong', part.replace(/^#+ /, '').replaceAll('**', '')))
  }
}

function table(block) {
  const box = element('div')
  box.className = 'columns'
  const grid = element('table')
  for (const [i, line] of block.trim().split('\n').entries()) {
    if (i === 1 && /^[\s|:-]+$/.test(line)) continue
    const row = grid.insertRow()
    for (const value of line.trim().slice(1, -1).split('|')) {
      const cell = element(i ? 'td' : 'th')
      inline(cell, value.trim())
      row.append(cell)
    }
  }
  box.append(grid)
  if (grid.rows[0].cells.length > 3) box.tabIndex = 0
  return box
}

function answer(text) {
  const body = element('div')
  body.className = 'answer'
  const content = /\\(?:text\{|\()/.test(text) ? typeset(text) : text
  const blocks = content.split(/(```[^\n]*\n[\s\S]*?```|(?:^\|[^\n]+\|[ \t]*(?:\n|$)){2,})/gm)
  for (const [n, block] of blocks.entries()) {
    if (!(n % 2)) inline(body, block)
    else if (block.startsWith('|')) body.append(table(block))
    else body.append(element('pre', block.replace(/^```[^\n]*\n|\n?```$/g, '').trimEnd()))
  }
  return body
}

function delivery(trial, letter) {
  const article = element('article')
  const title = element('h2', letter)
  const detail = element('details')
  const sources = element('ol')
  for (const record of trial.opened) sources.append(element('li', record))
  detail.append(element('summary', 'Four records opened'), sources)
  const original = element('details')
  const raw = element('pre', trial.work.text)
  raw.className = 'raw'
  original.append(element('summary', 'Original text'), raw)
  article.append(title, detail, answer(trial.work.text), original)
  return article
}

// Each critic saw two different label orders. Quote the original reason
// verbatim and give a key for that reading. Never rewrite a letter in the prose.
function critic(review, letters) {
  const detail = element('details')
  const vote = { first: 'kept ' + letters[0], second: 'kept ' + letters[1], tie: 'tie', unstable: 'unstable' }
  const who = label(review.judge) + (review.judge === review.builder ? ' (same model)' : '')
  detail.append(element('summary', who + ' · ' + vote[review.outcome]))
  for (const [i, call] of review.calls.entries()) {
    const key = 'Their A = your ' + letters[call.a] + ' · Their B = your ' + letters[1 - call.a]
    const note = JSON.parse(call.text.replace(/^```[^\n]*\n|\n?```$/g, ''))
    detail.append(element('b', 'Reading ' + (i + 1) + ' · ' + vote[review.votes[i]]),
      element('div', key), element('p', note.reason))
  }
  return detail
}

function showResult(choice, letters, reviews, names) {
  byId('choice').textContent = choice === 'tie' ? 'You called it a tie.' : 'You kept ' + choice + '.'
  byId('key').textContent = label(reviews[0].builder) + ' wrote both. ' +
    ['A', 'B'].map(letter => letter + ' used ' + names[letters.indexOf(letter)] + '.').join(' ')
  byId('critics').replaceChildren(...reviews.map(r => critic(r, letters)))
  byId('ballot').hidden = true
  byId('result').hidden = false
  byId('choice').focus({ preventScroll: true })
  byId('choice').scrollIntoView({ block: 'start' })
}

async function load() {
  const id = ++reading
  byId('reading').hidden = true
  byId('status').hidden = false
  byId('status').textContent = 'Loading the study…'
  try {
    const archive = await recorded
    if (id !== reading) return
    const [code, number, against] = (location.hash.slice(1) || start).split('-')
    task.value = Array.from(task.options).some(o => o.value === code) ? code : start.split('-')[0]
    pair.value = number === '2' ? '2' : '1'
    const name = task.value
    const development = archive.cases.development.includes(name)
    byId('comparison').hidden = !development
    control.value = development && against === 'prior' ? 'prior' : 'plain'
    const prior = control.value === 'prior'
    const builder = archive.builders[Number(pair.value) - 1]
    const exercise = await fetch('cases/' + name + '.json').then(json)
    if (id !== reading) return
    const reviews = archive.reviews.filter(r => r.case === name && r.builder === builder &&
      Boolean(r.guides[0].length) === prior)
    const trials = reviews[0].guides.map(g => archive.trials.find(t => t.case === name &&
      t.work.model === builder && t.guides[0] === g[0]))
    const letters = Math.random() < .5 ? ['A', 'B'] : ['B', 'A']
    const names = [prior ? 'the previous release' : 'no skill', 'the new ' + skill + ' skill']
    const sources = byId('evidence').querySelector('dl')
    sources.replaceChildren()
    for (const [title, content] of Object.entries(exercise.sources)) {
      sources.append(element('dt', title), element('dd', content))
    }
    byId('evidence').open = false
    byId('brief').textContent = exercise.brief
    byId('answers').replaceChildren(...['A', 'B'].map(letter => delivery(trials[letters.indexOf(letter)], letter)))
    byId('rubric').textContent = exercise.judge
    byId('rubric').parentElement.open = false
    if (byId('correction')) byId('correction').hidden = name !== 'y5'
    for (const button of byId('ballot').querySelectorAll('button')) {
      button.onclick = () => showResult(button.value, letters, reviews, names)
    }
    byId('result').hidden = true
    byId('ballot').hidden = false
    byId('status').hidden = true
    byId('reading').hidden = false
    byId('options').hidden = false
  } catch {
    if (id === reading) byId('status').textContent = 'This reading couldn’t load. Try again or open Method & results above.'
  }
}

function choose() {
  const development = task.selectedOptions[0].parentElement.label === 'Development'
  const suffix = development && control.value === 'prior' ? '-prior' : ''
  location.hash = task.value + '-' + pair.value + suffix
}

byId('options').onchange = choose
byId('next').onclick = () => {
  if (pair.value === '2') task.selectedIndex = (task.selectedIndex + 1) % task.options.length
  pair.value = pair.value === '1' ? '2' : '1'
  choose()
  task.focus({ preventScroll: true })
  window.scrollTo(0, 0)
}
window.addEventListener('hashchange', load)
load()
