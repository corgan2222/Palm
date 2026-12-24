//! Small copies of mod pictures for lists. A mod's own page shows the full picture.
use std::io::Cursor;

use anyhow::Result;
use image::{
    DynamicImage, ImageDecoder, ImageEncoder, Limits,
    codecs::{
        jpeg::{JpegDecoder, JpegEncoder},
        png::{PngDecoder, PngEncoder},
        webp::WebPDecoder,
    },
    imageops::FilterType,
};

/// Twice the widest list tile, so it stays sharp on a scaled screen.
pub const WIDTH: u32 = 800;

/// A copy `WIDTH` wide. `None` when the picture is small already, moves, or is a kind Palm leaves alone.
pub fn copy(b: &[u8]) -> Result<Option<Vec<u8>>> {
    let c = Cursor::new(b);
    match b {
        [0x89, b'P', b'N', b'G', ..] => {
            let d = PngDecoder::new(c)?;
            if d.is_apng()? { Ok(None) } else { shrink(d) }
        }
        [0xFF, 0xD8, ..] => shrink(JpegDecoder::new(c)?),
        [b'R', b'I', b'F', b'F', ..] => {
            let d = WebPDecoder::new(c)?;
            if d.has_animation() { Ok(None) } else { shrink(d) }
        }
        _ => Ok(None),
    }
}

fn shrink(mut d: impl ImageDecoder) -> Result<Option<Vec<u8>>> {
    if d.dimensions().0 <= WIDTH {
        return Ok(None);
    }
    // A tiny file can claim to be a huge picture.
    let mut limits = Limits::default();
    limits.max_alloc = Some(256 << 20);
    limits.reserve(d.total_bytes())?;
    d.set_limits(limits)?;
    let (turn, colours) = (d.orientation()?, d.icc_profile()?);
    // The copy is made in red, green and blue; a profile for grey or print colours would not fit it.
    if colours.as_ref().is_some_and(|c| c.get(16..20) != Some(b"RGB ")) {
        return Ok(None);
    }
    let mut p = DynamicImage::from_decoder(d)?;
    p.apply_orientation(turn);
    if p.width() <= WIDTH {
        return Ok(None);
    }
    let p = p.resize(WIDTH, u32::MAX, FilterType::CatmullRom);
    let mut out = vec![];
    let clear = p.color().has_alpha() && p.to_rgba8().pixels().any(|x| x[3] < 255);
    if clear {
        let mut e = PngEncoder::new(&mut out);
        if let Some(c) = colours {
            let _ = e.set_icc_profile(c);
        }
        DynamicImage::from(p.to_rgba8()).write_with_encoder(e)?;
    } else {
        let mut e = JpegEncoder::new_with_quality(&mut out, 92);
        if let Some(c) = colours {
            let _ = e.set_icc_profile(c);
        }
        DynamicImage::from(p.to_rgb8()).write_with_encoder(e)?;
    }
    Ok(Some(out))
}

#[cfg(test)]
mod tests {
    use image::{ImageFormat, Rgba, RgbaImage};

    use super::*;

    fn picture(w: u32, h: u32, alpha: u8, kind: ImageFormat) -> Vec<u8> {
        let p = DynamicImage::from(RgbaImage::from_pixel(w, h, Rgba([200, 40, 90, alpha])));
        let p = if kind == ImageFormat::Jpeg { p.to_rgb8().into() } else { p };
        let mut out = Cursor::new(vec![]);
        p.write_to(&mut out, kind).unwrap();
        out.into_inner()
    }

    #[test]
    fn wide_pictures_get_a_small_copy() {
        for kind in [ImageFormat::Png, ImageFormat::Jpeg, ImageFormat::WebP] {
            let small = copy(&picture(1600, 900, 255, kind)).unwrap().unwrap();
            assert_eq!(image::guess_format(&small).unwrap(), ImageFormat::Jpeg);
            let p = image::load_from_memory(&small).unwrap();
            assert_eq!((p.width(), p.height()), (800, 450));
            let x = p.to_rgb8()[(400, 200)];
            assert!(x[0].abs_diff(200) < 4 && x[1].abs_diff(40) < 4 && x[2].abs_diff(90) < 4, "{x:?}");
        }
    }

    #[test]
    fn see_through_pictures_stay_see_through() {
        let small = copy(&picture(1600, 900, 100, ImageFormat::Png)).unwrap().unwrap();
        assert_eq!(image::load_from_memory(&small).unwrap().to_rgba8()[(5, 5)][3], 100);
    }

    #[test]
    fn small_moving_and_other_pictures_are_left_alone() {
        assert!(copy(&picture(800, 600, 255, ImageFormat::Png)).unwrap().is_none());
        assert!(copy(b"GIF89a and the rest").unwrap().is_none());
        assert!(copy(b"<svg></svg>").unwrap().is_none());
        // The part that says a PNG moves, put in right after the header.
        let mut png = picture(1600, 900, 255, ImageFormat::Png);
        let mut part = b"acTL\0\0\0\x02\0\0\0\0".to_vec();
        part.extend(crc(&part).to_be_bytes());
        png.splice(33..33, [0, 0, 0, 8].into_iter().chain(part));
        assert!(copy(&png).unwrap().is_none());
        assert!(copy(&picture(1600, 900, 255, ImageFormat::Jpeg)[..200]).is_err());
    }

    fn crc(b: &[u8]) -> u32 {
        !b.iter().fold(!0, |c, x| (0..8).fold(c ^ u32::from(*x), |c, _| if c & 1 == 1 { c >> 1 ^ 0xEDB8_8320 } else { c >> 1 }))
    }
}
