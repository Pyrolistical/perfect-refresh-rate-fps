const std = @import("std");
const Constant = @import("../interface/constant.zig");
const wire = @import("../interface/wire.zig");
const arithmetic = @import("arithmetic.zig");

const constant = Constant.constant;
const speed = Constant.velocity(constant.player.speed);
const acceleration = Constant.acceleration(constant.player.acceleration);
const fraction = 10;
const eighth = 1 << 29;
const heading: [3][3]?u32 = .{ .{ 3, 4, 5 }, .{ 2, null, 6 }, .{ 1, 0, 7 } };
const obstacle = obstacles();

const Obstacle = struct { least: [2]i64, most: [2]i64 };

fn obstacles() [constant.arena.box.len]Obstacle {
    var list: [constant.arena.box.len]Obstacle = undefined;
    inline for (&list, constant.arena.box) |*item, box| {
        inline for (0..2) |axis| {
            const half = Constant.position(@divExact(constant.player.size[axis], 2));
            item.least[axis] = Constant.position(box.least[axis]) - half;
            item.most[axis] = Constant.position(box.most[axis]) + half;
        }
    }
    return list;
}

pub fn walk(state: *wire.State, key: wire.Key) void {
    state.velocity = approach(state.velocity, wish(state.yaw, key));
    for (0..2) |axis| {
        const step = state.velocity[axis];
        state.position[axis] +%= step;
        for (obstacle) |item| {
            if (inside(state.position, item)) {
                state.position[axis] = if (step > 0) item.least[axis] else item.most[axis];
                state.velocity[axis] = 0;
            }
        }
    }
}

fn wish(yaw: u32, key: wire.Key) [2]i64 {
    const along = 1 + @as(usize, @intFromBool(key.forward)) - @intFromBool(key.back);
    const across = 1 + @as(usize, @intFromBool(key.right)) - @intFromBool(key.left);
    const turn = heading[along][across] orelse return .{ 0, 0 };
    const angle = yaw +% turn * eighth;
    var velocity: [2]i64 = .{ arithmetic.cosine(angle), arithmetic.sine(angle) };
    for (&velocity) |*item| {
        item.* = @divTrunc(item.* *% speed, 1 << constant.format.direction);
    }
    if (square(velocity) > speed * speed) {
        const axis = @intFromBool(@abs(velocity[1]) > @abs(velocity[0]));
        velocity[axis] -%= std.math.sign(velocity[axis]);
    }
    return velocity;
}

fn approach(from: [2]i64, to: [2]i64) [2]i64 {
    const away: [2]i64 = .{ to[0] -% from[0], to[1] -% from[1] };
    const shift = constant.format.direction - constant.format.geometry - fraction;
    const length: i64 = @bitCast(arithmetic.squareRoot(@bitCast(square(away))) >> shift);
    if (length <= acceleration << fraction) {
        return to;
    }
    var velocity: [2]i64 = undefined;
    for (&velocity, from, away) |*item, start, distance| {
        item.* = @divTrunc(start *% length +% ((distance *% acceleration) << fraction), length);
    }
    return velocity;
}

fn inside(position: [2]i64, item: Obstacle) bool {
    return position[0] > item.least[0] and position[0] < item.most[0] and
        position[1] > item.least[1] and position[1] < item.most[1];
}

fn square(value: [2]i64) i64 {
    return value[0] *% value[0] +% value[1] *% value[1];
}
