import React, { useState, useRef, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { LanguagePicker } from './components/LanguagePicker'
import { Header } from './components/Header'
import { Icon, Aurora, SoundOrb } from './components/Artwork'
import { AudioError, decode } from './services/audio'
import { packs } from './services/assets'
import { toSrt } from './services/srtFormatter'
import './style.css'

const languages = { en:'English', hi:'Hindi', mr:'Marathi', ur:'Urdu', es:'Spanish' }

function Preview({ file }) {
  const ref = useRef(null)
  useEffect(() => {
    const src = URL.createObjectURL(file)
    ref.current.src = src
    return () => URL.revokeObjectURL(src)
  }, [file])
  return <audio ref={ref} controls preload="metadata" aria-label="Preview recording"/>
}

function Transcript({ job, clear }) {
  const audio = useRef(null)
  const confirm = useRef(null)
  const [time, setTime] = useState(0)
  const [message, setMessage] = useState('')
  const [links, setLinks] = useState({})
  useEffect(() => {
    const { recording, ...metadata } = job
    const make = (text, type) => URL.createObjectURL(new Blob([text], { type }))
    const urls = {
      audio: URL.createObjectURL(recording),
      txt: make(job.fullText, 'text/plain;charset=utf-8'),
      srt: make(toSrt(job.words), 'application/x-subrip;charset=utf-8'),
      json: make(JSON.stringify(metadata, null, 2), 'application/json')
    }
    setLinks(urls)
    return () => Object.values(urls).forEach(url => URL.revokeObjectURL(url))
  }, [job])

  useEffect(() => {
    const timer = setTimeout(() => clear('Transcript expired. Select a recording to start again.'),
      Math.max(0, Date.parse(job.expiresAt) - Date.now()))
    return () => clearTimeout(timer)
  }, [job, clear])

  function remove() {
    confirm.current.close()
    clear('')
  }

  return <section className="panel result">
    <div className="record">
      <span className="tile"><Icon name="sound" size={23}/></span>
      <div><strong>{job.originalFileName}</strong>
        <small>{languages[job.language]} &middot; {job.words.length} words</small></div>
      <button aria-label="Delete and start over" title="Delete and start over" className="circle danger"
        onClick={() => confirm.current.showModal()}><Icon name="trash"/></button>
    </div>
    <dialog ref={confirm} aria-labelledby="delete-title">
      <h2 id="delete-title">Delete this transcript?</h2>
      <p>This removes the temporary recording and transcript. Your original file and downloads stay on your device.</p>
      <div className="row">
        <button className="outline" onClick={() => confirm.current.close()}>Cancel</button>
        <button className="outline danger" onClick={remove}>Delete &amp; start over</button>
      </div>
    </dialog>
    <audio controls ref={audio} src={links.audio} aria-label="Transcript playback"
      onTimeUpdate={e => setTime(e.target.currentTime)}
      onError={() => setMessage('Audio unavailable. The recording may have expired.')}/>
    <article dir="auto" lang={job.language}>{job.words.length ? job.words.map(({ word, start, end }, i) =>
      <button key={i} className={time >= start && time < end ? 'active' : ''}
        onClick={() => {
          audio.current.currentTime = start
          audio.current.play().catch(() => setMessage('Playback unavailable.'))
        }}>{word}</button>) : 'No speech detected. Try a different recording.'}</article>
    <div className="row">
      <button className="outline" disabled={!job.fullText} onClick={async () => {
        try { await navigator.clipboard.writeText(job.fullText); setMessage('Copied to clipboard.') }
        catch { setMessage('Copy unavailable. Download TXT instead.') }
      }}><Icon name="copy"/>Copy text</button>
      <div className="exports">{['txt','srt','json'].map(format =>
        <a key={format} href={links[format]} download={job.originalFileName.replace(/\.[^.]+$/, '') + '.' + format} aria-label={'Download ' + format}>
          <Icon name="download" size={16}/>{format.toUpperCase()}</a>)}</div>
    </div>
    {message && <p role="status">{message}</p>}
  </section>
}

function App() {
  const [file, setFile] = useState(null)
  const [language, setLanguage] = useState('en')
  const [busy, setBusy] = useState(false)
  const [job, setJob] = useState(null)
  const [error, setError] = useState('')
  const [drag, setDrag] = useState(false)
  const picker = useRef(null)
  const clear = React.useCallback(message => { setJob(null); setError(message) }, [])

  const worker = useRef(null)
  const [attempt, retry] = useState(0)
  const [status, setStatus] = useState('Preparing TinyASR')
  const [progress, setProgress] = useState()
  const current = useRef(null)
  const pack = packs[language]

  useEffect(() => {
    setStatus('Preparing TinyASR')
    function fail(reason) {
      current.current = null
      setBusy(false)
      setStatus('failed')
      setError(reason || 'TinyASR could not start. Check your connection or try a recent browser.')
    }
    let task
    try {
      task = new Worker(new URL('./services/recognition.worker.js', import.meta.url), { type: 'module' })
      worker.current = task
      task.onerror = () => fail()
      task.onmessage = ({ data }) => {
        switch (data.type) {
          case 'loading': setStatus(data.message); break
          case 'ready': setStatus('ready'); break
          case 'error': fail(data.message); break
          case 'progress': setProgress(data.value); break
          case 'result':
            setJob({ ...current.current, ...data.result, expiresAt: new Date(Date.now()+1800000).toISOString() })
            current.current = null
            setBusy(false)
            setFile(null)
            break
        }
      }
      task.postMessage({ type:'init', pack, base:new URL('./tinyasr/', document.baseURI).href })
    } catch { fail() }
    return () => { task?.terminate(); worker.current = null }
  }, [pack, attempt])

  function choose(next) {
    if (!next || busy) return
    const problem = !/\.(mp3|wav)$/i.test(next.name) ? 'Choose an MP3 or WAV recording.' :
      !next.size || next.size > 50*1024*1024 ? 'Choose a non-empty file up to 50 MB.' : ''
    if (!problem) setFile(next)
    setError(problem)
  }

  async function submit(e) {
    e.preventDefault()
    if (busy) return
    if (status === 'failed') { setError(''); retry(n => n + 1); return }
    if (!file) return picker.current.click()
    if (status !== 'ready') return
    setBusy(true)
    setError('')
    setProgress(undefined)
    try {
      const pcm = await decode(file)
      current.current = { originalFileName:file.name, recording:file, engine:'TinyASR', language,
        durationSeconds:pcm.length / 16000, status:'completed' }
      worker.current.postMessage({ type:'transcribe', pcm, language }, [pcm.buffer])
    } catch (error) {
      current.current = null
      setBusy(false)
      setError(error instanceof AudioError ? error.message : 'Cannot decode this recording. Try a shorter MP3 or WAV supported by your browser.')
    }
  }

  return <>
    <Aurora/>
    <Header/>
    <main className={job ? 'review' : ''}>

      <h1>{job ? <>Your <em>transcript</em></> : <>Audio to <em>text</em></>}</h1>
      <p className="intro">{job ? 'Select a word to play from that moment.' : 'Transcribe recordings in your browser with word-level timestamps.'}</p>
      {job ? <Transcript job={job} clear={clear}/> :
        <form className="panel" onSubmit={submit}>
          <input hidden type="file" ref={picker} accept=".mp3,.wav" onChange={e => {
            choose(e.target.files[0]); e.target.value = ''
          }}/>
          {!file ? <button type="button" className={'drop ' + (drag ? 'drag' : '')}
            onClick={() => picker.current.click()}
            onDragOver={e => { e.preventDefault(); setDrag(true) }}
            onDragLeave={() => setDrag(false)}
            onDrop={e => { e.preventDefault(); setDrag(false); choose(e.dataTransfer.files[0]) }}>
            <SoundOrb/>
            <strong>{drag ? 'Release to add your file' : 'Drop your audio here'}</strong>
            <small>MP3 or WAV &nbsp;&middot;&nbsp; Up to 50 MB and 10 minutes</small>
            <span className="outline"><Icon name="upload" size={17}/>Browse files</span>
          </button> :
          <div className="selected">
            <div className="record">
              <span className="tile"><Icon name="sound" size={23}/></span>
              <div><strong>{file.name}</strong><small>{(file.size/1048576).toFixed(2)} MB</small></div>
              {!busy && <button className="circle" type="button" aria-label="Remove recording"
                onClick={() => { setFile(null); setError('') }}><Icon name="close"/></button>}
            </div>
            {busy ? <div role="status" className="processing">
              <SoundOrb active/>
              <progress aria-label="Transcription progress" max="1" value={progress}/>
              {progress == null ? 'Preparing audio' : Math.round(progress * 100) + '% transcribed'} &middot; Keep this tab open
            </div> :
              <Preview file={file}/>}
          </div>}
          <div className="controls">
            <LanguagePicker languages={languages} value={language} disabled={busy}
              onChange={code => { setError(''); setLanguage(code) }}/>
            <button className="primary" disabled={busy || (status !== 'ready' && status !== 'failed')}>
              {status === 'failed' ? 'Retry setup' : busy ? 'Transcribing...' : status !== 'ready' ? 'Preparing model...' : <>Transcribe audio <Icon name="arrow" size={20}/></>}
            </button>
          </div>
          {status !== 'ready' && status !== 'failed' &&
            <div role="status"><progress aria-label="Model setup"/>{status} &middot; About 35 MB on first use</div>}
          {status === 'failed' && !error && <p role="alert">TinyASR unavailable. Retry setup to continue.</p>}
          {error && <p role="alert">{error}</p>}
        </form>}
      <footer>{job ? <><Icon name="time" size={16}/>Download before {new Date(job.expiresAt).toLocaleTimeString()} or leaving this page.</> :
        <><Icon name="shield" size={17}/>Audio stays on your device &middot; Results expire in 30 min</>}</footer>
    </main>
    <div className="credit"><span className={'state ' + status.split(' ')[0]} aria-hidden="true"/><a className="license" href="./tinyasr/NOTICE.txt" target="_blank" rel="noreferrer">TinyASR</a>{status === 'ready' ? 'ready' : status === 'failed' ? 'unavailable' : 'loading'}</div>
  </>
}
createRoot(document.getElementById('root')).render(<App/>)
