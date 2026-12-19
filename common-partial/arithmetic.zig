const std = @import("std");
const format = @import("../interface/constant.zig").constant.format;

const quarter_bits = 30;
const quarter = 1 << quarter_bits;
const coefficient_bits = 32;
const coefficient = expand();

fn expand() [8]i64 {
    const right = std.math.pi / 2.0;
    var list: [8]i64 = undefined;
    comptime var term = right;
    comptime var order = 1.0;
    inline for (&list) |*item| {
        item.* = @round(term * (1 << coefficient_bits));
        term *= -right * right / ((order + 1) * (order + 2));
        order += 2;
    }
    return list;
}

pub fn sine(angle: u32) i32 {
    const part: i64 = angle % quarter;
    const value = rise(if (angle & quarter == 0) part else quarter - part);
    return if (angle & (2 * quarter) == 0) value else -value;
}

pub fn cosine(angle: u32) i32 {
    return sine(angle +% quarter);
}

pub fn squareRoot(value: u64) u64 {
    var left = value;
    var rest: u64 = 0;
    var root: u64 = 0;
    for (0..@bitSizeOf(u64) / 2 + format.direction - format.geometry) |_| {
        rest = rest << 2 | left >> 62;
        left <<= 2;
        const trial = root << 2 | 1;
        root <<= 1;
        if (rest >= trial) {
            rest -%= trial;
            root |= 1;
        }
    }
    return root;
}

fn rise(part: i64) i32 {
    const square = (part *% part) >> quarter_bits;
    var sum: i64 = 0;
    var index = coefficient.len;
    while (index > 0) {
        index -= 1;
        sum = coefficient[index] +% ((sum *% square) >> quarter_bits);
    }
    const shift = quarter_bits + coefficient_bits - format.direction;
    return @truncate((part *% sum +% (1 << (shift - 1))) >> shift);
}
