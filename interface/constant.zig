const std = @import("std");

pub const Box = struct { name: []const u8, least: [3]i32, most: [3]i32 };

pub const Constant = struct {
    quantum: u32,
    rewind: struct { cap: u32 },
    format: struct { position: u6, geometry: u6, direction: u6 },
    arena: struct { width: i32, depth: i32, box: []const Box },
    player: struct {
        size: [3]i32,
        eye: i32,
        spawn: struct { x: i32, y: i32, yaw: i32, pitch: i32 },
        pitch: i32,
        speed: i32,
        acceleration: i32,
    },
    target: struct {
        body: struct { size: [3]i32 },
        head: struct { size: [3]i32 },
        line: struct { y: i32, least: i32, most: i32 },
        start: struct { x: i32, direction: i32 },
        speed: i32,
        reversal: struct { least: u32, most: u32, seed: u32 },
    },
    weapon: struct { range: i32, cooldown: u32 },
    view: struct { field: i32, width: u32, height: u32, count: i32 },
    interpolation: struct { delay: u32, extrapolation: u32 },
    knob: struct {
        cap: []const u32,
        tick: struct { value: []const u32, start: u32 },
        latency: struct { most: u32, step: u32, start: u32 },
    },
};

pub const constant: Constant = @import("constant.zon");

const millimetre = 1000;
const second = 1_000_000 / constant.quantum;
const turn = 360_000;

fn nearest(comptime dividend: comptime_int, comptime divisor: comptime_int) comptime_int {
    return @divFloor(2 * dividend + divisor, 2 * divisor);
}

pub fn position(comptime value: comptime_int) i64 {
    return nearest(value << constant.format.position, millimetre);
}

pub fn geometry(comptime value: comptime_int) i32 {
    return nearest(value << constant.format.geometry, millimetre);
}

pub fn velocity(comptime value: comptime_int) i64 {
    return nearest(value << constant.format.position, millimetre * second);
}

pub fn acceleration(comptime value: comptime_int) i64 {
    return nearest(value << constant.format.position, millimetre * second * second);
}

pub fn yaw(comptime value: comptime_int) u32 {
    return @intCast(@mod(nearest(value << 32, turn), 1 << 32));
}

pub fn pitch(comptime value: comptime_int) i32 {
    return nearest(value << 32, turn);
}

pub fn toGeometry(value: i64) i32 {
    const shift = constant.format.position - constant.format.geometry;
    return @truncate((value +% (1 << (shift - 1))) >> shift);
}

test "derived formats" {
    try std.testing.expectEqual(21_474_836, velocity(constant.player.speed));
    try std.testing.expectEqual(262_470, yaw(constant.view.count));
    try std.testing.expectEqual(1 << 30, yaw(constant.player.spawn.yaw));
    try std.testing.expectEqual(geometry(constant.player.eye), toGeometry(position(constant.player.eye)));
}
