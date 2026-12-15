#![no_std]

use core::panic::PanicInfo;

#[panic_handler]
fn panic(_info: &PanicInfo) -> ! {
    loop {}
}

/// Calcule la coordonnée X d'anticipation balistique FCC (120 Hz)
#[no_mangle]
pub extern "C" fn compute_lead_x(ex: f32, evx: f32, tof: f32, assist: f32) -> f32 {
    ex + evx * tof * assist
}

/// Calcule la coordonnée Z d'anticipation balistique FCC (120 Hz)
#[no_mangle]
pub extern "C" fn compute_lead_z(ez: f32, evz: f32, tof: f32, assist: f32) -> f32 {
    ez + evz * tof * assist
}

/// Vérifie la ligne de vue (LOS) 2D entre le segment A(ax,az)->B(bx,bz) et un obstacle circulaire O(ox,oz,orad).
/// Retourne 1 si la ligne de vue est dégagée, 0 si un obstacle masque la cible.
#[no_mangle]
pub extern "C" fn check_los_clear(
    ax: f32,
    az: f32,
    bx: f32,
    bz: f32,
    ox: f32,
    oz: f32,
    orad: f32,
) -> i32 {
    let abx = bx - ax;
    let abz = bz - az;
    let len_sq = abx * abx + abz * abz;
    if len_sq < 0.0001 {
        return 1;
    }
    let mut t = ((ox - ax) * abx + (oz - az) * abz) / len_sq;
    if t < 0.0 {
        t = 0.0;
    } else if t > 1.0 {
        t = 1.0;
    }
    let cx = ax + abx * t;
    let cz = az + abz * t;
    let dx = ox - cx;
    let dz = oz - cz;
    if dx * dx + dz * dz < orad * orad {
        0
    } else {
        1
    }
}

/// Atténuation d'onde de choc réaliste selon la distance radiale au point d'impact
#[no_mangle]
pub extern "C" fn blast_falloff(dist: f32, effective_radius: f32) -> f32 {
    let denom = effective_radius + 1.5;
    if denom <= 0.001 {
        return 0.38;
    }
    let f = 1.0 - (dist / denom) * 0.58;
    if f < 0.38 {
        0.38
    } else if f > 1.0 {
        1.0
    } else {
        f
    }
}

/// Absorption atmosphérique acoustique (fréquence de coupure passe-bas en Hz)
#[no_mangle]
pub extern "C" fn acoustic_cutoff_hz(slant_range_m: f32, zoom_factor: f32) -> f32 {
    let hz = 12500.0 - slant_range_m * 1.4 + zoom_factor * 1600.0;
    if hz < 3200.0 {
        3200.0
    } else if hz > 14000.0 {
        14000.0
    } else {
        hz
    }
}

/// Intégrateur balistique de traînée aérodynamique à pas fixe (dt = 8,33 ms)
#[no_mangle]
pub extern "C" fn ballistic_drag_vz(vz: f32, drag_k: f32, dt: f32) -> f32 {
    let factor = 1.0 - drag_k * dt;
    if factor <= 0.0 {
        0.0
    } else {
        vz * factor
    }
}
