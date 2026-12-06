// The camera kept inside the room it is in: the walls, the floor and the ceiling limit where it may
// go, so a dolly or an orbit cannot put the lens inside a wall, under the floor or through the
// ceiling (from there the room shows as its surfaces' backs: the void).
//
// Each venue says what its room is (cameraVolume(), world meters): a box, or a round room, with its
// floor and its ceiling (the hall's floor map, Luminara's soffits, the lowered ceilings), and a
// curved wall where there is one (Azurea's glass). One rule for all of them: the point being looked
// at (the orbit's target) stays a margin inside, and the camera no further from it than the first
// surface on the line between them, so the view keeps its direction and only comes closer.

import * as THREE from 'three';

export const CAMERA_MARGIN = 0.12;		// m: the lens kept this far off a wall, the floor, the ceiling

const _p = new THREE.Vector3(), _d = new THREE.Vector3();

/** A volume's height (`floor`, `ceiling`): a number or a function of (x, z). */
const height = ( v, key, x, z ) => {

	const h = v[ key ];
	return typeof h === 'function' ? h( x, z ) : h;

};

const lowZ = ( v, x ) => ( typeof v.minZ === 'function' ? v.minZ( x ) : v.minZ );

/** Inside the volume, a margin `m` off its surfaces. */
export function insideVolume( v, p, m = CAMERA_MARGIN ) {

	if ( ! v ) return true;
	if ( v.kind === 'circle' ) {

		if ( Math.hypot( p.x - v.cx, p.z - v.cz ) > v.r - m ) return false;

	} else {

		if ( p.x < v.minX + m || p.x > v.maxX - m ) return false;
		const z0 = lowZ( v, p.x );
		if ( p.z < z0 + m || p.z > v.maxZ - m ) return false;

	}
	return p.y > height( v, 'floor', p.x, p.z ) + m && p.y < height( v, 'ceiling', p.x, p.z ) - m;

}

/** `p` moved to the nearest point inside the volume, a margin `m` in (the target, the fallback). */
export function clampIntoVolume( v, p, m = CAMERA_MARGIN ) {

	if ( ! v ) return p;
	if ( v.kind === 'circle' ) {

		const dx = p.x - v.cx, dz = p.z - v.cz, d = Math.hypot( dx, dz ), lim = Math.max( 1e-3, v.r - m );
		if ( d > lim ) {

			p.x = v.cx + dx * lim / d;
			p.z = v.cz + dz * lim / d;

		}

	} else {

		p.x = Math.min( Math.max( p.x, v.minX + m ), v.maxX - m );		// (x first: the front wall may follow it)
		const z0 = lowZ( v, p.x );
		p.z = Math.min( Math.max( p.z, z0 + m ), Math.max( z0 + m, v.maxZ - m ) );

	}
	const y0 = height( v, 'floor', p.x, p.z ) + m, y1 = height( v, 'ceiling', p.x, p.z ) - m;
	p.y = Math.min( Math.max( p.y, y0 ), Math.max( y0, y1 ) );
	return p;

}

/**
 * An orbit camera brought back into its room: the target clamped inside (a pan cannot put the point
 * being looked at through a wall), the camera pulled along the line to it until it is inside, a
 * margin off the surfaces, the shortest it can come to the target. `minDistance`: the controls' own
 * closest approach: the target is then kept that far inside too, so the controls' next update
 * (which pushes the camera back out to their minDistance) cannot push it through the wall again.
 * Returns true when the camera was moved.
 */
export function confineOrbitCamera( camera, target, v, { margin = CAMERA_MARGIN, minDistance = 0 } = {} ) {

	if ( ! v ) return false;
	clampIntoVolume( v, target, Math.max( margin, minDistance + margin ) );
	const p = camera.position;
	if ( insideVolume( v, p, margin ) ) return false;
	_d.subVectors( p, target );
	const len = _d.length();
	if ( len < 1e-4 ) { clampIntoVolume( v, p, margin ); return true; }
	// the farthest point along the line from the target that is still inside (the room convex): a
	// bisection, 12 steps: 0.02 % of the distance for a room some 20 m across
	let lo = 0, hi = 1;
	for ( let i = 0; i < 12; ++ i ) {

		const mid = ( lo + hi ) / 2;
		_p.copy( target ).addScaledVector( _d, mid );
		if ( insideVolume( v, _p, margin ) ) lo = mid; else hi = mid;

	}
	p.copy( target ).addScaledVector( _d, lo );
	return true;

}

/**
 * The clamp's push-in kept to the frame it is for. The controls read the camera's distance off its own
 * position, every update of their own and their pointer handlers' too: left at the clamped distance, a
 * wall the camera brushed against would become the orbit's new distance for good, and the view would
 * never come back out. So the wall only pulls the camera in for the frame drawn, and the position they
 * asked for is put back as soon as it is drawn. Should something else move the camera meanwhile — a
 * viewpoint chosen, a script's pose, the handheld's — that is taken as the new wish.
 */
export class CameraConfine {

	constructor() {

		this.want = new THREE.Vector3();		// where the controls put the camera
		this.applied = new THREE.Vector3();		// where the clamp put it for the frame
		this.drawn = new THREE.Vector3();		// where the last frame was drawn from
		this.pushed = false;

	}

	/**
	 * After the draw: the position the controls asked for back (their update reads the distance off the
	 * camera's own position — theirs, and their pointer handlers' too). Unless something else has moved the
	 * camera since — a viewpoint chosen, a script's pose — which is then the new wish.
	 */
	restore( camera ) {

		this.drawn.copy( camera.position );
		if ( this.pushed && camera.position.distanceToSquared( this.applied ) < 1e-8 ) camera.position.copy( this.want );
		this.pushed = false;

	}

	/** After the controls' update: the camera inside the volume, a margin off the surfaces; the wish kept. */
	apply( camera, target, v, opts ) {

		this.want.copy( camera.position );
		if ( ! confineOrbitCamera( camera, target, v, opts ) ) { this.drawn.copy( camera.position ); return false; }
		this.applied.copy( camera.position );
		this.pushed = true;
		return true;

	}

}
