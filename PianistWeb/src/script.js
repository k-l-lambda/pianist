// Scene scripts: a YAML file describing a timed sequence of camera moves, screen power, MIDI
// playback, handheld camera settings and any scene parameter from the GUI. Picked from the GUI
// (together with the MIDI files it names) or loaded from public/scripts/ (?script=name.yaml).
//
//   title: Evening etude
//   end: 190                       # optional: an offline render (tools/render-video.mjs, render-audio.mjs)
//                                  # stops here unless --to is given, though music still plays on (live:
//                                  # nothing changes; without it the render ends 2 s after the script)
//   midi:                          # aliases -> files: picked alongside, else from the site's midi/
//                                  # folder (sub-paths too: yin/01.mid); ./ or ../ = from the script
//     etude: beyer05.mid
//   timeline:
//     - at: 0                      # seconds, or "1:05.5"; `after: 2` (or at: +2) = 2 s after
//                                  # the previous event started; `gap: 0.5` = 0.5 s after the
//                                  # previous gap event, and everything timed after it, has
//                                  # *finished* (MIDI / audio / boot / camera move / tween)
//       set:                       # GUI controls by "Folder/Label" (or label / property name);
//         Lighting/Preset: Golden hour    # numbers can tween: give `duration` (and `ease`); a preset fades too
//       camera: { position: [ 0.6, 1.3, 1.6 ], target: [ 0, 0.9, -0.2 ], fov: 36 }   # a cut
//       defocus: { delay: 0.8, duration: 0.9, amount: 1 }   # the lens loses focus for a moment
//                                  # and finds it again (depth of field), `delay` s after the
//                                  # event; `defocus: true` = the defaults (0, 0.9 s, 1)
//       handheld: { enabled: true, shake: 0.6, walk: 1, person: true }   # focusHunt: the phone's
//                                  # focus hunting now and then on quick moves (1; 0 = never);
//                                  # floor: true = follow the venue's floor (the Berlin hall's map):
//                                  # camera y's are then heights above the floor under the phone,
//                                  # steps up / down taken as steps (handheldmode.js);
//                                  # refocus: a defocus when the depth at the frame's centre jumps
//                                  # (true); aeLag: the exposure adapting with a 0.6 s lag (true; on
//                                  # the preset's exposure, when auto exposure is off)
//       set: { "Render/Auto exposure": true }   # the frame's light sets the exposure (offline renders:
//                                  # on unless --ae off; handheld: the mean light of the past 0.8 s)
//     - at: 1
//       screen: on                 # on | off
//       door: { which: stage-right, open: 1, duration: 1.4, ease: inOutSine }   # a venue's door
//                                  # (the Berlin hall's stage doors: stage-right (+z), stage-left
//                                  # (-z) or both; open 0 closed .. 1 wide, 90 degrees into the
//                                  # hall); swung over `duration` s (0: at once); `door: open` |
//                                  # `door: close` = stage-right, at once
//       focus: { distance: near, blur: 1 }   # the lens's focus held (depth of field on all along):
//                                  # on `distance` m, or `near` = the depth at the frame's centre
//                                  # when first read (handheld refocus), held; `blur` scales it (1:
//                                  # a phone's main camera pushed a little: focused at 1.2 m, 8 m a
//                                  # few px soft). `focus: { auto: true, duration: 0.8, ease:
//                                  # inOutSine }` (or `focus: auto`) gives it back to the
//                                  # autofocus over `duration` s (the focus moving in dioptres, the
//                                  # blur down). Held and releasing: no refocus on a depth jump
//     - at: 2
//       camera:                    # a move from wherever the camera is, through the keys
//         duration: 6
//         ease: inOutSine          # linear | inOutSine | inOutCubic | in | out
//         timing: arc              # arc (default): even speed along the path (position and target each
//                                  # by its own length); keys: each key at an even share of the time (the
//                                  # speed set by the keys' spacing: a long smooth move with its own pace)
//         path:
//           - { position: [ 0.3, 1.25, 1.1 ], target: [ 0, 0.9, -0.2 ] }
//           - { position: [ 0, 1.2, 0.6 ], target: [ 0, 0.85, -0.2 ], fov: 30 }
//     - at: 3
//       midi: etude                # alias or file; or { play: etude, from: 0, tempo: 1 },
//                                  # or stop | pause | resume
//     - at: 6
//       midi: { play: yin/premiere-01.mid, roll: voice, subtitle: 下午好 }   # roll mode for
//                                  # this file: music (default) | voice (speech played by the
//                                  # piano: falls 6x faster, green, no particles); `subtitle`
//                                  # shows at the top of the screen while it plays
//     - at: 9
//     - gap: 0                     # after a user recording: its speech end (trailing silence
//       midi: { play: yin/a.mid, roll: voice, think: 1.6 }  # excluded) + 0.6 s listening, then
//                                  # `think` s thinking, then the voice's first note sounds (its
//                                  # MIDI starts earlier by its lead-in, so the roll comes in)
//       midi: { stop: 2 }          # fade the file out over 2 s, then stop; { pause: 0.15 } the
//                                  # same, but paused: the roll stays frozen where it was
//     - gap: 0.4
//       audio: user/hello.opus     # an audio file (site's audio/ folder, ./ = from the script);
//                                  # or { play: name, volume: 0.8, from: 0 } | stop; for the
//                                  # offline sound track: position: [x, y, z] (the voice; default
//                                  # the phone holder's mouth), facing: [x, y, z] (where it is turned)
//   audio:                         # optional aliases, like midi:
//     - after: 1.6
//       play:                      # notes played by hand on the piano (live: sound, keys, the
//         - { note: F2, at: 0, dur: 0.1, vel: 0.7 }    # red rising roll); `note` a name (F2,
//         - { note: G#2, at: 0.6, dur: 0.4 }           # G#2 / Ab2) or a MIDI number; `at` the
//                                  # onset, `dur` key-down (s, from the event); vel 0..1 (0.7)
//
// Several actions may share one event; it has finished when all of them have (`screen: on` when
// the power-on animation and chime are done). The script ends when every event has fired and
// finished; `loop: true` starts it over.
// Camera moves drive the orbit target and position before the controls update, so the handheld
// mode, when on, adds its shake and walking on top.

import * as THREE from 'three';
import { parse } from 'yaml';
import { parseMidiEvents } from './midi.js';

const SKIP_STEP = 0.01;		// s, playFrom()'s steps through the skipped part
const MIDI_TAIL = 500;		// ms the MIDI player keeps playing past a file's end (its release)

/**
 * The script's context while playFrom() skips ahead: like `real`, but the MIDI player, recordings,
 * the screen, played notes and the status icon only simulated (times from the player's clock);
 * goLive() then starts on `real` whatever is still going and hands every simulated object over to
 * its real counterpart (busy() checks made during the skip keep working).
 */
function skipContext( real, player ) {

	const ctx = Object.create( real );
	const timers = [];
	let live = false, power = null, rollMode = null, subtitle = '', status = null;
	const now = () => player.time;
	const durations = new Map();
	const midi = {
		buf: null, name: null, dur: 0, pos0: 0, t0: 0, running: false,
		load( buf, name ) {

			if ( live ) return real.midi.load( buf, name );
			if ( ! durations.has( buf.byteLength + name ) ) durations.set( buf.byteLength + name, parseMidiEvents( buf.slice( 0 ) ).duration );
			Object.assign( this, { buf, name, dur: durations.get( buf.byteLength + name ), pos0: 0, running: false } );

		},
		seek( ms ) {

			if ( live ) return real.midi.seek( ms );
			this.pos0 = Math.max( 0, Math.min( ms, this.dur ) );
			this.t0 = now();

		},
		play() {

			if ( live ) return real.midi.play();
			if ( this.pos0 >= this.dur ) this.pos0 = 0;
			this.running = true;
			this.t0 = now();

		},
		pause() {

			if ( live ) return real.midi.pause();
			this.pos0 = this.position;
			this.running = false;

		},
		resume() { return live ? real.midi.resume() : this.play(); },
		stop() {

			if ( live ) return real.midi.stop();
			this.running = false;
			this.pos0 = 0;

		},
		fadeOut( seconds, opts = {} ) {

			if ( live ) return real.midi.fadeOut( seconds, opts );
			return new Promise( done => timers.push( { at: now() + seconds, run: () => {

				if ( opts.pause ) this.pause(); else this.stop();
				done();

			} } ) );

		},
		get position() { return live ? real.midi.position : this.running ? this.pos0 + ( now() - this.t0 ) * 1000 : this.pos0; },
		get playing() { return live ? real.midi.playing : this.running; },
	};
	const sounds = [];
	ctx.midi = midi;
	ctx.audio = { ...real.audio, play( buffer, { volume = 1, from = 0, name, ...opts } = {} ) {

		if ( live ) return real.audio.play( buffer, { volume, from, name, ...opts } );
		const h = { buffer, volume, from, name, opts, t0: now(), stopped: false, real: null,
			get playing() { return this.real ? this.real.playing : ! this.stopped && now() < this.t0 + buffer.duration - from; },
			stop() { if ( this.real ) this.real.stop(); this.stopped = true; } };
		sounds.push( h );
		return h;

	} };
	ctx.setScreenPower = on => live ? real.setScreenPower( on ) : power = on;
	ctx.screenBusy = () => live ? real.screenBusy?.() ?? false : false;
	ctx.noteOn = ( ...a ) => live && real.noteOn?.( ...a );
	ctx.noteOff = ( ...a ) => live && real.noteOff?.( ...a );
	ctx.setRollMode = m => live ? real.setRollMode?.( m ) : rollMode = m;
	ctx.setSubtitle = t => live ? real.setSubtitle?.( t ) : subtitle = t;
	ctx.setStatus = ( st, level ) => live ? real.setStatus?.( st, level ) : status = st;
	ctx.defocus = ( ...a ) => live && real.defocus?.( ...a );
	ctx.tick = () => {

		if ( midi.running && midi.position > midi.dur + MIDI_TAIL ) {

			midi.running = false;
			midi.pos0 = midi.dur;

		}

		for ( let i = timers.length - 1; i >= 0; -- i ) if ( timers[ i ].at <= now() ) timers.splice( i, 1 )[ 0 ].run();

	};
	ctx.goLive = () => {

		// (the simulated state first: once live, the stubs read the real objects)
		const pos = midi.position, running = midi.running, t = now();
		live = true;
		if ( power !== null ) real.setScreenPower( power, { instant: true } );
		if ( rollMode ) real.setRollMode?.( rollMode );
		// the MIDI file: where it is now, playing or (paused) frozen on the screen
		if ( midi.buf && ( running || pos > 0 ) && pos < midi.dur ) {

			real.midi.load( midi.buf, midi.name );
			real.midi.seek( pos );
			if ( running ) real.midi.play();

		}

		real.setSubtitle?.( running ? subtitle : '' );
		for ( const h of sounds ) if ( ! h.stopped && t < h.t0 + h.buffer.duration - h.from ) {

			h.real = real.audio.play( h.buffer, { volume: h.volume, from: h.from + t - h.t0, name: h.name, ...h.opts } );

		}

		if ( status ) real.setStatus?.( status );

	};
	return ctx;

}

// note name (C4 = 60; F2, G#2, Ab2, A#2) or MIDI number -> MIDI number
const STEPS = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
function notePitch( v, where ) {

	if ( typeof v === 'number' && Number.isInteger( v ) && v >= 0 && v <= 127 ) return v;
	const m = String( v ).trim().match( /^([A-Ga-g])([#b♯♭]?)(-?\d)$/ );
	if ( ! m ) throw new Error( `${ where }: bad note "${ v }"` );
	const acc = m[ 2 ] === '#' || m[ 2 ] === '♯' ? 1 : m[ 2 ] === 'b' || m[ 2 ] === '♭' ? - 1 : 0;
	return 12 * ( Number( m[ 3 ] ) + 1 ) + STEPS[ m[ 1 ].toLowerCase() ] + acc;

}

// the assistant's state on the screen (setStatus): listening while a user recording plays, up to
// LISTEN_TAIL after its speech ends (trailing silence excluded); thinking for a midi event's
// `think`; speaking while a voice MIDI sounds
const LISTEN_TAIL = 0.6;			// s after the user's speech ends
const SPEECH_FLOOR = 0.01;			// 20 ms RMS below this x the clip's peak RMS (-40 dB) is silence

const EASE = {
	linear: t => t,
	inOutSine: t => 0.5 - 0.5 * Math.cos( Math.PI * t ),
	inOutCubic: t => t < 0.5 ? 4 * t * t * t : 1 - ( - 2 * t + 2 ) ** 3 / 2,
	in: t => t * t,
	out: t => 1 - ( 1 - t ) * ( 1 - t ),
};

// a light preset's intensities faded as they are seen (x the exposure): _presetStep
const SEEN_LIGHTS = [ 'key', 'top', 'wash', 'house', 'lamps', 'env' ];

const HANDHELD = { enabled: 'Handheld camera/Handheld', shake: 'Handheld camera/Shake', walk: 'Handheld camera/Walking motion', drift: 'Handheld camera/Operator drift', bursts: 'Handheld camera/Operator bursts', floor: 'Handheld camera/Follow floor', focusHunt: 'Handheld camera/Focus hunting', refocus: 'Handheld camera/Depth refocus', aeLag: 'Handheld camera/Exposure lag', person: 'Handheld camera/Person (reflections)' };

const vec = ( a, what ) => {

	if ( ! Array.isArray( a ) || a.length !== 3 || ! a.every( Number.isFinite ) ) throw new Error( `${ what }: expected [x, y, z]` );
	return new THREE.Vector3( ...a );

};

function parseTime( v, prev ) {

	if ( v === undefined ) return prev;
	if ( typeof v === 'number' ) return v;
	const s = String( v ).trim();
	if ( s.startsWith( '+' ) ) return prev + Number( s.slice( 1 ) );
	const m = s.match( /^(\d+):(\d+(?:\.\d+)?)$/ );
	if ( m ) return Number( m[ 1 ] ) * 60 + Number( m[ 2 ] );
	const n = Number( s );
	if ( ! Number.isFinite( n ) ) throw new Error( `bad time "${ v }"` );
	return n;

}

export class ScriptPlayer {

	/**
	 * @param ctx { camera, controls, gui, setScreenPower(on), noteOn(pitch, vel), noteOff(pitch) (live,
	 *              as played on the keyboard), screenBusy() (power-on / -off still
	 *              animating), setRollMode('music' | 'voice'), setSubtitle(text), midi: { load(buffer, name), play(),
	 *              pause(), resume(), stop(), fadeOut(s, { pause }) -> Promise, seek(s), playing },
	 *              audio: { decode(arrayBuffer) -> Promise<AudioBuffer>, play(buffer, { volume, from })
	 *              -> { stop(), playing } }, setStatus(status, level) (assistant state icon) }
	 */
	constructor( ctx ) {

		this.ctx = ctx;
		this.script = null;
		this.playing = false;
		this.time = 0;
		this.onState = null;		// ( text ) => void, for the GUI
		this._midiBuffers = new Map();
		this._audioBuffers = new Map();
		this._audioSpeech = new Map();		// file -> { end (s, speech end), env (20 ms RMS / peak) }
		this._midiLead = new Map();			// file -> s before its first note
		this._sounds = [];			// playing audio handles
		this._held = new Set();			// pitches a `play` event holds down

	}

	get title() {

		return this.script?.title ?? '';

	}

	/**
	 * Load a script. MIDI names are looked up among `files` (other picked files) first; then a
	 * bare name is fetched from `midiURL` (the site's midi/ folder), a path relative to `baseURL`
	 * (where the script came from).
	 */
	async load( text, { name = 'script', files = [], baseURL = null, midiURL = null, audioURL = null } = {} ) {

		// YAML reads an unquoted `at: +2` as the number 2: keep the sign as a string
		const doc = parse( text.replace( /^(\s*(?:-\s+)?at:\s*)\+(\d[\d.]*)\s*$/gm, '$1"+$2"' ) );
		if ( ! doc || ! Array.isArray( doc.timeline ) ) throw new Error( 'a script needs a `timeline:` list' );
		const aliases = doc.midi ?? {}, audioAliases = doc.audio ?? {};
		const events = [];
		// with `gap:` (relative to the previous event's end) events run in file order and are timed
		// as they go; without it every time is known up front and events are sorted by it
		const chained = doc.timeline.some( e => e.gap !== undefined );
		let t = 0;
		for ( const [ i, e ] of doc.timeline.entries() ) {

			let when;
			if ( e.gap !== undefined ) when = { gap: Number( e.gap ) };
			else if ( e.after !== undefined ) when = { after: Number( e.after ) };
			else if ( e.at !== undefined && ! /^\s*\+/.test( String( e.at ) ) ) when = { at: parseTime( e.at, 0 ) };
			else when = { after: e.at === undefined ? 0 : parseTime( e.at, 0 ) };
			t = when.at ?? t + ( when.after ?? 0 );
			if ( Object.values( when ).some( v => ! Number.isFinite( v ) ) ) throw new Error( `timeline[${ i }]: bad at / after / gap` );
			events.push( Object.assign( this._compile( e, t, i ), { when } ) );

		}

		if ( ! chained ) events.sort( ( a, b ) => a.at - b.at );

		// MIDI: fetch / read everything up front
		const wanted = new Set( events.filter( e => e.midi?.play ).map( e => aliases[ e.midi.play ] ?? e.midi.play ) );
		const byName = new Map( files.map( f => [ f.name.toLowerCase(), f ] ) );
		this._midiBuffers.clear();
		for ( const file of wanted ) {

			const base = file.split( /[\\/]/ ).pop().toLowerCase();
			let buffer;
			// names and sub-paths (yin/01.mid) are in the site's midi/ folder; ./ or ../ paths are
			// relative to the script; full URLs as they are
			const from = /^\.\.?\//.test( file ) || /^[a-z]+:/i.test( file ) ? baseURL : midiURL ?? baseURL;
			if ( byName.has( base ) ) buffer = await byName.get( base ).arrayBuffer();
			else if ( from ) {

				const res = await fetch( new URL( file, from ) );
				if ( ! res.ok ) throw new Error( `MIDI "${ file }": ${ res.status }` );
				buffer = await res.arrayBuffer();
				// a missing file can come back as the site's HTML page (dev server / SPA fallback)
				if ( new TextDecoder().decode( new Uint8Array( buffer, 0, 4 ) ) !== 'MThd' ) throw new Error( `MIDI "${ file }": not a MIDI file (${ res.url })` );

			} else throw new Error( `MIDI "${ file }" not found: pick it together with the script` );
			this._midiBuffers.set( file, buffer );
			try {

				const first = parseMidiEvents( buffer.slice( 0 ) ).events.find( e => e.d.subtype === 'noteOn' && e.d.velocity > 0 );
				this._midiLead.set( file, first ? first.time / 1000 : 0 );

			} catch {

				this._midiLead.set( file, 0 );

			}

		}

		// audio: fetch and decode everything up front
		this._audioBuffers.clear();
		for ( const file of new Set( events.filter( e => e.audio?.play ).map( e => audioAliases[ e.audio.play ] ?? e.audio.play ) ) ) {

			const base = file.split( /[\\/]/ ).pop().toLowerCase();
			let data;
			const from = /^\.\.?\//.test( file ) || /^[a-z]+:/i.test( file ) ? baseURL : audioURL ?? baseURL;
			if ( byName.has( base ) ) data = await byName.get( base ).arrayBuffer();
			else if ( from ) {

				const res = await fetch( new URL( file, from ) );
				if ( ! res.ok ) throw new Error( `audio "${ file }": ${ res.status }` );
				if ( /text\/html/.test( res.headers.get( 'content-type' ) ?? '' ) ) throw new Error( `audio "${ file }": not found (${ res.url })` );
				data = await res.arrayBuffer();

			} else throw new Error( `audio "${ file }" not found: pick it together with the script` );
			try {

				const buffer = await this.ctx.audio.decode( data );
				this._audioBuffers.set( file, buffer );
				this._audioSpeech.set( file, speechOf( buffer ) );

			} catch ( err ) {

				throw new Error( `audio "${ file }": cannot decode (${ err.message })` );

			}

		}

		this.stop();
		const end = doc.end !== undefined ? Number( doc.end ) : null;
		if ( end !== null && ! ( end > 0 ) ) throw new Error( `end: ${ doc.end }: seconds, above 0` );
		this.script = { title: doc.title ?? name, loop: !! doc.loop, seed: doc.seed, end, aliases, audioAliases, events, chained };		// (seed: an offline render's random seed, src/main.js)
		this._state( `${ events.length } events` );
		return this.script;

	}

	_compile( e, at, i ) {

		const where = `timeline[${ i }]`;
		const out = { at, end: at, src: e };
		if ( e.camera ) {

			const c = e.camera;
			if ( c.path || c.duration ) {

				const keys = c.path ?? [ c ];
				out.camera = {
					move: true,
					duration: Math.max( 0.01, Number( c.duration ?? 3 ) ),
					ease: EASE[ c.ease ?? 'inOutSine' ] ?? EASE.inOutSine,
					byKeys: c.timing === 'keys',
					keys: keys.map( ( k, j ) => ( {
						position: vec( k.position, `${ where }.camera.path[${ j }].position` ),
						target: vec( k.target, `${ where }.camera.path[${ j }].target` ),
						fov: k.fov,
					} ) ),
				};
				out.end = at + out.camera.duration;

			} else out.camera = { position: vec( c.position, `${ where }.camera.position` ), target: vec( c.target, `${ where }.camera.target` ), fov: c.fov };

		}

		if ( e.screen !== undefined ) out.screen = e.screen === true || e.screen === 'on';
		if ( e.door !== undefined ) {

			const d = typeof e.door === 'object' ? e.door : { open: e.door === 'open' || e.door === true ? 1 : 0 };
			if ( typeof e.door === 'string' && ! [ 'open', 'close', 'closed' ].includes( e.door ) ) throw new Error( `${ where }.door: open | close | { which, open, duration, ease }` );
			out.door = { which: String( d.which ?? 'stage-right' ), open: THREE.MathUtils.clamp( Number( d.open ?? 1 ), 0, 1 ), duration: Math.max( 0, Number( d.duration ?? 0 ) || 0 ), ease: EASE[ d.ease ?? 'inOutSine' ] ?? EASE.inOutSine };
			if ( ! Number.isFinite( out.door.open ) ) throw new Error( `${ where }.door.open: 0..1` );
			out.end = Math.max( out.end, at + out.door.duration );

		}
		if ( e.focus !== undefined ) {

			const f = typeof e.focus === 'object' ? e.focus : e.focus === 'auto' ? { auto: true } : { distance: e.focus };
			if ( f.auto ) {

				out.focus = { auto: true, duration: Math.max( 0, Number( f.duration ?? 0.8 ) || 0 ), ease: EASE[ f.ease ?? 'inOutSine' ] ?? EASE.inOutSine };
				out.end = Math.max( out.end, at + out.focus.duration );

			} else {

				const dist = f.distance === 'near' || f.distance === undefined ? 'near' : Number( f.distance );
				if ( dist !== 'near' && ! ( dist > 0 ) ) throw new Error( `${ where }.focus.distance: near | metres` );
				out.focus = { distance: dist, blur: f.blur !== undefined ? Math.max( 0, Number( f.blur ) || 0 ) : 1 };

			}

		}
		if ( e.defocus !== undefined ) {

			const d = typeof e.defocus === 'object' ? e.defocus : {};
			out.defocus = { delay: Math.max( 0, Number( d.delay ) || 0 ), duration: Number( d.duration ) > 0 ? Number( d.duration ) : 0.9, amount: d.amount !== undefined ? Number( d.amount ) : 1 };

		}
		if ( e.midi !== undefined ) {

			const m = e.midi;
			if ( typeof m === 'string' && [ 'stop', 'pause', 'resume' ].includes( m ) ) out.midi = { action: m };
			else if ( typeof m === 'object' && ( m.stop !== undefined || m.pause !== undefined ) ) {

				const v = m.stop ?? m.pause;
				out.midi = { action: m.stop !== undefined ? 'stop' : 'pause', fade: Math.max( 0, Number( v === true ? 0 : v ) || 0 ) };

			}
			else if ( typeof m === 'string' ) out.midi = { play: m, from: 0 };
			else out.midi = { play: m.play, from: Number( m.from ?? 0 ), tempo: m.tempo, roll: m.roll, subtitle: m.subtitle, think: Math.max( 0, Number( m.think ?? 0 ) || 0 ) };
			if ( out.midi.roll !== undefined && ! [ 'music', 'voice' ].includes( out.midi.roll ) ) throw new Error( `${ where }.midi.roll: music | voice` );

		}

		if ( e.audio !== undefined ) {

			const a = e.audio;
			if ( a === 'stop' ) out.audio = { action: 'stop' };
			else if ( typeof a === 'string' ) out.audio = { play: a, volume: 1, from: 0 };
			else {

				out.audio = { play: a.play, volume: Number( a.volume ?? 1 ), from: Number( a.from ?? 0 ) };
				// where the voice comes from, and where it is turned (scene metres; for the offline
				// sound track's room simulation): position defaults to the phone holder's mouth
				if ( a.position !== undefined ) out.audio.position = vec( a.position, `${ where }.audio.position` ).toArray();
				if ( a.facing !== undefined ) out.audio.facing = vec( a.facing, `${ where }.audio.facing` ).toArray();

			}
			if ( out.audio.play !== undefined && ! out.audio.play ) throw new Error( `${ where }.audio: give a file` );

		}

		if ( e.play !== undefined ) {

			const list = Array.isArray( e.play ) ? e.play : [ e.play ];
			out.play = list.map( ( n, j ) => {

				const w = `${ where }.play[${ j }]`;
				const at = Number( n.at ?? 0 ), dur = Number( n.dur ?? 0.2 ), vel = Number( n.vel ?? 0.7 );
				if ( ! ( at >= 0 ) || ! ( dur > 0 ) || ! ( vel > 0 && vel <= 1 ) ) throw new Error( `${ w }: at >= 0, dur > 0, 0 < vel <= 1` );
				return { pitch: notePitch( n.note, w ), at, dur, vel };

			} );
			out.end = Math.max( out.end, at + Math.max( ...out.play.map( n => n.at + n.dur ) ) );

		}

		const set = { ...( e.set ?? {} ) };
		for ( const [ k, path ] of Object.entries( HANDHELD ) ) if ( e.handheld?.[ k ] !== undefined ) set[ path ] = e.handheld[ k ];
		if ( out.midi?.tempo !== undefined ) set[ 'MIDI player/Tempo' ] = out.midi.tempo;
		if ( Object.keys( set ).length ) {

			out.set = set;
			out.setDuration = Number( e.duration ?? 0 );
			out.setEase = EASE[ e.ease ?? 'inOutSine' ] ?? EASE.inOutSine;
			out.end = Math.max( out.end, at + out.setDuration );

		}

		return out;

	}

	// ---- playback ---------------------------------------------------------------------------

	play() {

		if ( ! this.script ) return;
		this.stop();
		this.playing = true;
		this.time = 0;
		this._next = 0;
		this._moves = [];			// running camera moves / parameter tweens
		this._tweens = [];
		this._midiStarted = false;
		this._prevStart = 0;
		this._segment = [];			// busy() of the events since the last gap event
		this._busy = [];			// busy() of every fired event
		this._midiToken = 0;
		this._voiceToken = - 1;			// token of the playing voice MIDI
		this._voiceOnset = 0;			// its first note, s of file time
		this._voiceThinks = false;		// it came after a thinking pause (its lead-in still thinks)
		this._pending = [];				// deferred actions { at, run, think }
		this._listens = [];				// { until, start, from, env } of user recordings
		this.ctx.setStatus?.( 'idle' );
		this._state( 'playing' );

	}

	/**
	 * Play from `from` s into the timeline: everything before it runs at once, silent (MIDI files
	 * and recordings simulated from their lengths, no screen animation, no played notes), so the
	 * events' times come out as in a full run; then whatever is still going at `from` starts
	 * there (the MIDI file seeked, recordings from their offset, the screen on without its boot).
	 */
	async playFrom( from ) {

		this.play();
		if ( ! ( from > 0 ) ) return;
		const real = this.ctx, sim = skipContext( real, this );
		this.ctx = sim;
		this._skipping = true;
		try {

			let i = 0;
			while ( this.playing && this.time < from - 1e-6 ) {

				this.update( Math.min( SKIP_STEP, from - this.time ) );
				sim.tick();
				if ( ++ i % 400 === 0 ) await new Promise( r => setTimeout( r, 0 ) );		// (the page stays responsive)
				else await null;		// (a MIDI start settles in a promise)

			}

		} finally {

			this.ctx = real;
			this._skipping = false;
			sim.goLive();

		}

	}

	stop() {

		if ( ! this.playing ) return;
		this.playing = false;
		if ( this._midiStarted ) this.ctx.midi.stop();
		for ( const h of this._sounds ) h.stop();
		this._sounds = [];
		for ( const p of this._held ) this.ctx.noteOff?.( p );		// let go of played notes
		this._held.clear();
		this.ctx.setRollMode?.( 'music' );
		this.ctx.setSubtitle?.( '' );
		this.ctx.setStatus?.( null );
		this._pending = [];
		this._listens = [];
		this._moves = [];
		this._tweens = [];
		this._state( 'stopped' );

	}

	/** Per frame, after the handheld pose is restored and before controls.update(). */
	update( dt ) {

		if ( ! this.playing ) return;
		this.time += dt;
		const { events } = this.script;
		for ( ; ; ) {

			const e = events[ this._next ];
			if ( ! e ) break;
			const w = e.when;
			if ( ! this.script.chained ) {

				if ( e.at > this.time ) break;

			} else if ( w.gap !== undefined ) {

				// the previous line (and whatever was timed off it) has to finish; then `gap` more
				if ( this._segment.some( b => b() ) ) break;
				if ( this._prevEnd === undefined ) this._prevEnd = this.time;
				if ( this.time < this._prevEnd + w.gap ) break;

			} else if ( this.time < ( w.at ?? this._prevStart + w.after ) ) break;
			++ this._next;
			this._prevStart = this.time;
			this._prevEnd = undefined;
			const busy = this._fire( e );
			if ( w.gap !== undefined ) this._segment = [ busy ]; else this._segment.push( busy );
			this._busy.push( busy );

		}

		// camera move: the newest running one wins
		this._moves = this._moves.filter( m => this.time < m.t0 + m.duration );
		const m = this._moves[ this._moves.length - 1 ];
		if ( m ) {

			const u = m.ease( THREE.MathUtils.clamp( ( this.time - m.t0 ) / m.duration, 0, 1 ) );
			const at = m.byKeys ? 'getPoint' : 'getPointAt';		// (timing: keys: the curves' own parameter, a key at each even share)
			this._pose( m.position[ at ]( u ), m.target[ at ]( u ), m.fov( u ) );

		}

		// parameter tweens (numbers); heavy handlers (relight) at most 4x per second
		for ( const tw of this._tweens ) {

			const u = tw.ease( THREE.MathUtils.clamp( ( this.time - tw.t0 ) / tw.duration, 0, 1 ) );
			if ( tw.preset ) { this._presetStep( tw, u ); tw.done = u >= 1; continue; }
			if ( tw.door ) { this.ctx.setDoor?.( tw.door, tw.from + ( tw.to - tw.from ) * u ); tw.done = u >= 1; continue; }
			tw.controller.setValue( tw.from + ( tw.to - tw.from ) * u );
			if ( u >= 1 || this.time - tw.finished > 0.25 ) {

				tw.controller._callOnFinishChange();
				tw.finished = this.time;

			}

			tw.done = u >= 1;

		}

		this._tweens = this._tweens.filter( tw => ! tw.done );

		this._sounds = this._sounds.filter( h => h.playing );

		// deferred actions (a voice reply after its thinking time)
		if ( this._pending.length ) {

			const due = this._pending.filter( p => this.time >= p.at ).sort( ( a, b ) => a.at - b.at );
			this._pending = this._pending.filter( p => this.time < p.at );
			for ( const p of due ) p.run();

		}

		this._updateStatus();

		// end: everything fired and finished
		if ( this._next >= events.length && ! this._moves.length && ! this._tweens.length && ! this._busy.some( b => b() ) ) {

			if ( this.script.loop ) this.play();
			else {

				this.playing = false;
				this.ctx.setRollMode?.( 'music' );
				this.ctx.setStatus?.( null );
				this._state( 'finished' );

			}

		}

	}

	/** Run an event's actions; returns busy(): true until all of them have finished. */
	_fire( e ) {

		const t0 = this.time, parts = [];
		if ( e.set ) {

			this._set( e.set, e.setDuration, e.setEase );
			if ( e.setDuration > 0 ) parts.push( () => this.time < t0 + e.setDuration );

		}
		if ( e.camera ) {

			const c = e.camera, { camera, controls } = this.ctx;
			if ( c.move ) {

				const start = { position: camera.position.clone(), target: controls.target.clone(), fov: camera.fov };
				// the orbit target in handheld mode sits 1 cm ahead of the lens: use a point at the
				// distance of the first key's target instead, along the current view
				const ahead = c.keys[ 0 ].target.distanceTo( c.keys[ 0 ].position );
				start.target = new THREE.Vector3( 0, 0, - ahead ).applyQuaternion( camera.quaternion ).add( camera.position );
				const keys = [ start, ...c.keys ];
				const fovs = [];
				let f = start.fov;
				for ( const k of keys ) fovs.push( f = k.fov ?? f );
				const curve = pts => pts.length > 2 ? new THREE.CatmullRomCurve3( pts, false, 'centripetal' ) : new THREE.LineCurve3( pts[ 0 ], pts[ 1 ] );
				const move = {
					t0, duration: c.duration, ease: c.ease, byKeys: c.byKeys,
					position: curve( keys.map( k => k.position ) ),
					target: curve( keys.map( k => k.target ) ),
					fov: u => {

						const x = u * ( fovs.length - 1 ), i = Math.min( Math.floor( x ), fovs.length - 2 );
						return THREE.MathUtils.lerp( fovs[ i ], fovs[ i + 1 ], x - i );

					},
				};
				this._moves = [ move ];		// a newer move replaces the running one
				parts.push( () => this._moves.includes( move ) );

			} else {

				this._moves = [];
				this._pose( c.position, c.target, c.fov );

			}

		}

		if ( e.defocus ) {

			const d = e.defocus;
			this._pending.push( { at: t0 + d.delay, run: () => this.ctx.defocus?.( d.duration, d.amount ) } );
			parts.push( () => this.time < t0 + d.delay + d.duration );

		}

		if ( e.focus ) this.ctx.focus?.( e.focus );		// (held / released: main.js setFocus, on the clock)

		if ( e.door ) {

			// (a door's swing is a tween on the clock: the offline render's frames step it as they step a fade)
			const d = e.door;
			this._tweens = this._tweens.filter( tw => tw.door !== d.which );
			if ( d.duration > 0 ) {

				this._tweens.push( { door: d.which, from: this.ctx.getDoor?.( d.which ) ?? 0, to: d.open, t0, duration: d.duration, ease: d.ease } );
				parts.push( () => this.time < t0 + d.duration );

			} else this.ctx.setDoor?.( d.which, d.open );

		}

		if ( e.screen !== undefined ) {

			this.ctx.setScreenPower( e.screen );
			// a frame for the animation / chime to start; at most 10 s (the roll is hidden while path tracing)
			if ( this.ctx.screenBusy ) parts.push( () => this.time < t0 + 0.1 || ( this.time < t0 + 10 && this.ctx.screenBusy() ) );

		}

		if ( e.midi ) {

			const m = e.midi, midi = this.ctx.midi;
			if ( m.action === 'stop' || m.action === 'pause' ) {

				const pause = m.action === 'pause';
				if ( m.fade > 0 && midi.fadeOut ) {

					let fading = true;
					midi.fadeOut( m.fade, { pause } ).finally( () => fading = false );
					parts.push( () => fading );

				} else if ( pause ) midi.pause(); else midi.stop();

			}
			else if ( m.action === 'resume' ) midi.resume();
			else {

				const file = this.script.aliases[ m.play ] ?? m.play;
				const st = { starting: true, token: - 1 };
				const start = () => {

					this.ctx.setRollMode?.( m.roll ?? 'music' );
					this.ctx.setSubtitle?.( m.subtitle ?? '' );
					midi.load( this._midiBuffers.get( file ).slice( 0 ), file.split( /[\\/]/ ).pop() );
					if ( m.from ) midi.seek( m.from * 1000 );
					Promise.resolve( midi.play() ).finally( () => st.starting = false );
					this._midiStarted = true;
					st.token = ++ this._midiToken;		// a later file ends this one
					if ( m.roll === 'voice' ) {

						this._voiceToken = st.token;
						this._voiceOnset = Math.max( 0, ( this._midiLead.get( file ) ?? 0 ) - ( m.from || 0 ) );
						this._voiceThinks = m.think > 0;

					}

				};
				if ( m.think > 0 ) {

					// think, then the first note sounds: the file starts earlier by its lead-in, so
					// its first bars fall in while the icon still shows thinking
					const lead = Math.max( 0, ( this._midiLead.get( file ) ?? 0 ) - ( m.from || 0 ) );
					this._pending.push( { at: t0 + Math.max( 0, m.think - lead ), run: start } );
					this._pending.push( { at: t0 + m.think, run: () => {}, think: true } );

				} else start();
				parts.push( () => st.starting || this._pending.some( p => p.run === start ) || ( this._midiToken === st.token && midi.playing ) );

			}

		}

		if ( e.audio ) {

			if ( e.audio.action === 'stop' ) {

				for ( const h of this._sounds ) h.stop();
				this._sounds = [];

			} else {

				const file = this.script.audioAliases[ e.audio.play ] ?? e.audio.play;
				const h = this.ctx.audio.play( this._audioBuffers.get( file ), { volume: e.audio.volume, from: e.audio.from, name: file, position: e.audio.position, facing: e.audio.facing } );
				this._sounds.push( h );
				// finished when the speech ends (its trailing silence does not count)
				const sp = this._audioSpeech.get( file ), from = e.audio.from || 0;
				const end = t0 + Math.max( 0, ( sp?.end ?? this._audioBuffers.get( file ).duration ) - from );
				this._listens.push( { start: t0, until: end + LISTEN_TAIL, from, env: sp?.env, h } );
				parts.push( () => h.playing && this.time < end );

			}

		}

		if ( e.play ) {

			// played by hand: each note on at t0 + at, off at + dur (live: sound, keys, red roll)
			for ( const n of e.play ) {

				this._pending.push( { at: t0 + n.at, run: () => {

					if ( this._held.has( n.pitch ) ) this.ctx.noteOff?.( n.pitch );		// a repeat
					this.ctx.noteOn?.( n.pitch, n.vel );
					this._held.add( n.pitch );

				} } );
				this._pending.push( { at: t0 + n.at + n.dur, run: () => {

					if ( ! this._held.has( n.pitch ) ) return;
					this.ctx.noteOff?.( n.pitch );
					this._held.delete( n.pitch );

				} } );

			}

			const last = t0 + Math.max( ...e.play.map( n => n.at + n.dur ) );
			parts.push( () => this.time < last );

		}

		return () => parts.some( p => p() );

	}

	/** The assistant's state for the screen icon: thinking > speaking > listening > idle. */
	_updateStatus() {

		if ( ! this.ctx.setStatus ) return;
		const midi = this.ctx.midi, t = this.time;
		this._listens = this._listens.filter( l => t < l.until );
		let status = 'idle', level = 0;
		const voicing = this._midiToken === this._voiceToken && midi.playing && ( midi.position ?? Infinity ) >= this._voiceOnset * 1000;
		if ( this._pending.some( p => p.think ) || ( this._voiceThinks && this._midiToken === this._voiceToken && midi.playing && ! voicing ) ) status = 'thinking';
		else if ( voicing ) status = 'speaking';
		else if ( this._listens.length ) {

			status = 'listening';
			for ( const l of this._listens ) {

				if ( ! l.env || ! l.h.playing ) continue;
				const i = Math.floor( ( t - l.start + l.from ) / 0.02 );
				if ( i >= 0 && i < l.env.length ) level = Math.max( level, l.env[ i ] );

			}

		}

		this.ctx.setStatus( status, level );

	}

	_pose( position, target, fov ) {

		const { camera, controls } = this.ctx;
		camera.position.copy( position );
		// handheld, following the floor (handheld: { floor: true }): the position's y is a height above the
		// floor under it, the target a world point; aimed from the eye's real height (the target lowered by the floor)
		controls.target.copy( target );
		controls.target.y -= this.ctx.floorOffset?.( position ) ?? 0;
		camera.lookAt( controls.target );
		if ( fov !== undefined && fov !== camera.fov ) {

			camera.fov = fov;
			camera.updateProjectionMatrix();

		}

	}

	// ---- scene parameters (GUI controllers) ---------------------------------------------------

	_controller( key ) {

		const all = this.ctx.gui.controllersRecursive();
		const pathOf = c => {

			const parts = [ c._name ];
			for ( let g = c.parent; g && g.parent; g = g.parent ) parts.unshift( g._title );
			return parts.join( '/' );

		};

		const k = key.toLowerCase();
		const hit = all.find( c => pathOf( c ).toLowerCase() === k )
			?? all.find( c => c._name.toLowerCase() === k )
			?? all.find( c => c.property.toLowerCase() === k );
		if ( ! hit ) throw new Error( `no scene parameter "${ key }"` );
		return hit;

	}

	_set( values, duration, ease ) {

		for ( const [ key, value ] of Object.entries( values ) ) {

			let c;
			try {

				c = this._controller( key );

			} catch ( err ) {

				console.warn( 'script:', err.message );
				continue;

			}

			this._tweens = this._tweens.filter( tw => tw.controller !== c );
			const venue = c.object;
			if ( duration > 0 && c.property === 'preset' && venue?.presets?.[ value ] && venue.light ) {

				// a lighting preset, faded: its numbers and colours from the light as it is to the preset's, what one of
				// them leaves unset at its default (saturation, bloom: the Berlin hall's Recital sets them, its Spotlight
				// not); the tone mapping crossfaded (light.toneFade: the page mixes the two curves, tonemix.js); its other
				// settings switched at the end. (The tone mapping, saturation and bloom threshold switched at once at the
				// fade's start: the Liebestraum's 4 s, its midtones a third brighter from one frame to the next)
				const { toneFade: _, ...from } = venue.light, to = { ...from, tone: undefined, saturation: undefined, bloom: undefined, bloomThreshold: undefined, ...venue.presets[ value ] };
				this._tweens.push( { controller: c, preset: value, venue, from, to, t0: this.time, duration, ease } );
				continue;

			}
			if ( duration > 0 && typeof value === 'number' && typeof c.getValue() === 'number' ) {

				this._tweens.push( { controller: c, from: c.getValue(), to: value, t0: this.time, duration, ease, finished: this.time } );

			} else {

				c.setValue( value );
				c._callOnFinishChange();

			}

		}

	}

	/** A preset fade's step: the venue's light at `u` between the two, relit (every step: no stairs in a render). */
	_presetStep( tw, u ) {

		const L = tw.venue.light, isColor = v => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test( v );
		const D = this.ctx.lightDefaults?.() ?? {};
		for ( const k of new Set( [ ...Object.keys( tw.from ), ...Object.keys( tw.to ) ] ) ) {

			if ( k === 'tone' ) continue;
			const a = tw.from[ k ] ?? D[ k ], b = tw.to[ k ] ?? D[ k ];
			if ( typeof a === 'number' && typeof b === 'number' ) L[ k ] = u >= 1 ? tw.to[ k ] : a + ( b - a ) * u;
			else if ( isColor( a ) && isColor( b ) ) L[ k ] = '#' + new THREE.Color( a ).lerp( new THREE.Color( b ), u ).getHexString();
			else L[ k ] = u >= 1 ? tw.to[ k ] : tw.from[ k ];

		}
		// the lights as they are seen (intensity x exposure) faded linearly, not the intensities and the exposure
		// apart: their product dipped. Spotlight -> House lights up: the top light 1000 -> 260 under an exposure
		// 1.25 -> 0.56, the piano a third darker a quarter in while the house lights had barely come up: the
		// frame darker first, then brighter. Now each light's share of the frame goes one way only
		const Ea = tw.from.exposure ?? D.exposure, Eb = tw.to.exposure ?? D.exposure;
		if ( u < 1 && typeof Ea === 'number' && typeof Eb === 'number' && Ea > 0 && Eb > 0 ) {

			const E = Ea + ( Eb - Ea ) * u;
			for ( const k of SEEN_LIGHTS ) {

				const a = tw.from[ k ] ?? D[ k ], b = tw.to[ k ] ?? D[ k ];
				if ( typeof a === 'number' && typeof b === 'number' ) L[ k ] = ( a * Ea + ( b * Eb - a * Ea ) * u ) / E;

			}

		}
		// the tone mapping: the preset's own from the start, the old one's curve mixed in until the end
		L.tone = tw.to.tone;
		L.toneFade = u < 1 && tw.from.tone !== tw.to.tone ? { from: tw.from.tone, t: u } : undefined;
		if ( u >= 1 ) { Object.assign( L, tw.to ); delete L.toneFade; tw.venue.preset = tw.preset; }
		const folder = tw.controller.parent;
		folder.controllersRecursive().forEach( x => x.updateDisplay() );
		// relit: through one of the folder's own controls (its onFinishChange: the page's refreshLighting)
		// (its callback itself: lil-gui's _callOnFinishChange fires only after a change through that control).
		// Not while skipping to a start (a seek steps the timeline in small steps: a relight each, hundreds in a
		// burst, lost the GPU context): there only once the fade is done, and the light as it is when going live
		if ( this._skipping && u < 1 ) { tw.relightLive = true; return; }
		const x = folder.controllers.find( x => x !== tw.controller && x._onFinishChange );
		x?._onFinishChange.call( x, x.getValue() );

	}

	_state( text ) {

		this.onState?.( text );

	}

}

/**
 * Where the speech in a recording ends: the last 20 ms frame whose RMS is above SPEECH_FLOOR x the
 * loudest frame's (falls back to the clip's end). Also the RMS envelope, 0..1 against its 95th
 * percentile frame, for the listening icon.
 */
function speechOf( buffer ) {

	const sr = buffer.sampleRate, hop = Math.round( sr * 0.02 ), n = Math.floor( buffer.length / hop );
	const ch = Array.from( { length: buffer.numberOfChannels }, ( _, c ) => buffer.getChannelData( c ) );
	const rms = new Float32Array( n );
	for ( let i = 0; i < n; ++ i ) {

		let s2 = 0;
		for ( const d of ch ) for ( let k = i * hop; k < ( i + 1 ) * hop; ++ k ) s2 += d[ k ] * d[ k ];
		rms[ i ] = Math.sqrt( s2 / ( hop * ch.length ) );

	}

	const peak = rms.reduce( ( a, b ) => Math.max( a, b ), 0 );
	let last = - 1;
	for ( let i = n - 1; i >= 0; -- i ) if ( rms[ i ] > SPEECH_FLOOR * peak ) {

		last = i;
		break;

	}

	const sorted = [ ...rms ].sort( ( a, b ) => a - b ), ref = sorted[ Math.floor( n * 0.95 ) ] || 1;
	const env = rms.map( v => Math.min( 1, v / ref ) );
	return { end: last >= 0 && peak > 0 ? ( last + 1 ) * hop / sr : buffer.duration, env, duration: buffer.duration };

}
