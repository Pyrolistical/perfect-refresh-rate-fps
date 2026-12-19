const std = @import("std");
const Constant = @import("../interface/constant.zig");
const wire = @import("../interface/wire.zig");
const arithmetic = @import("arithmetic.zig");
const movement = @import("movement.zig");
const shape = @import("shape.zig");

const constant = Constant.constant;
const pitch_limit: i64 = Constant.pitch(constant.player.pitch);
const body = standing(constant.target.body.size, 0);
const head = standing(constant.target.head.size, constant.target.body.size[2]);
const arena = boxes();
const Self = @This();

const Box = struct { least: [3]i32, most: [3]i32 };

const Nearest = struct {
    part: wire.Part = .none,
    distance: i64 = shape.range,

    fn offer(self: *Nearest, part: wire.Part, distance: ?i64) void {
        const candidate = distance orelse return;
        if (candidate < self.distance) {
            self.* = .{ .part = part, .distance = candidate };
        }
    }
};

fn standing(comptime size: [3]i32, comptime floor: i32) Box {
    const reach: [2]i32 = .{ Constant.geometry(@divExact(size[0], 2)), Constant.geometry(@divExact(size[1], 2)) };
    return .{
        .least = .{ -reach[0], -reach[1], Constant.geometry(floor) },
        .most = .{ reach[0], reach[1], Constant.geometry(floor + size[2]) },
    };
}

fn around(corner: [3]i32, x: i32, y: i32) [3]i32 {
    return .{ corner[0] +% x, corner[1] +% y, corner[2] };
}

fn boxes() [constant.arena.box.len]Box {
    var list: [constant.arena.box.len]Box = undefined;
    inline for (&list, constant.arena.box) |*item, box| {
        inline for (0..3) |axis| {
            item.least[axis] = Constant.geometry(box.least[axis]);
            item.most[axis] = Constant.geometry(box.most[axis]);
        }
    }
    return list;
}

state: wire.State,
input: wire.Input,
shot: ?wire.Shot,

pub fn init() Self {
    return .{
        .state = .{
            .quantum = 0,
            .position = .{ Constant.position(constant.player.spawn.x), Constant.position(constant.player.spawn.y) },
            .velocity = .{ 0, 0 },
            .yaw = Constant.yaw(constant.player.spawn.yaw),
            .pitch = Constant.pitch(constant.player.spawn.pitch),
            .cooldown = 0,
            .shot = 0,
        },
        .input = .{},
        .shot = null,
    };
}

pub fn apply(self: *Self, input: wire.Input) void {
    self.input = input;
}

pub fn advance(self: *Self, quantum: u32) void {
    self.shot = null;
    while (self.state.quantum < quantum) {
        self.step();
    }
}

pub fn pose(self: *const Self) wire.Pose {
    const eye: i64 = Constant.position(constant.player.eye);
    return .{
        .eye = .{ self.state.position[0], self.state.position[1], eye },
        .yaw = self.state.yaw,
        .pitch = self.state.pitch,
    };
}

pub fn fired(self: *const Self) ?wire.Shot {
    return self.shot;
}

pub fn evaluate(ray: wire.Ray, target: [2]i64) wire.Hit {
    const x = Constant.toGeometry(target[0]);
    const y = Constant.toGeometry(target[1]);
    var nearest: Nearest = .{};
    nearest.offer(.head, shape.box(ray, around(head.least, x, y), around(head.most, x, y)));
    nearest.offer(.body, shape.box(ray, around(body.least, x, y), around(body.most, x, y)));
    for (arena) |box| {
        nearest.offer(.arena, shape.box(ray, box.least, box.most));
    }
    return .{ .part = nearest.part, .distance = shape.round(nearest.distance) };
}

pub fn serialize(self: *const Self) wire.State {
    return self.state;
}

pub fn restore(self: *Self, state: wire.State) void {
    self.state = state;
    self.shot = null;
}

fn step(self: *Self) void {
    self.state.quantum +%= 1;
    self.state.cooldown -|= 1;
    self.turn(self.input.before);
    if (self.input.key.trigger and self.state.cooldown == 0) {
        self.shoot();
    }
    self.turn(self.input.after);
    self.input.before = .{ 0, 0 };
    self.input.after = .{ 0, 0 };
    movement.walk(&self.state, self.input.key);
}

fn turn(self: *Self, count: [2]i32) void {
    const yaw: i64 = @as(i64, count[0]) *% self.input.scale;
    const pitch: i64 = @as(i64, count[1]) *% self.input.scale;
    self.state.yaw -%= @truncate(@as(u64, @bitCast(yaw)));
    self.state.pitch = @intCast(std.math.clamp(@as(i64, self.state.pitch) -| pitch, -pitch_limit, pitch_limit));
}

fn shoot(self: *Self) void {
    self.state.shot +%= 1;
    self.state.cooldown = constant.weapon.cooldown;
    const view = self.pose();
    const pitch: u32 = @bitCast(view.pitch);
    const level = arithmetic.cosine(pitch);
    self.shot = .{
        .id = self.state.shot,
        .quantum = self.state.quantum,
        .ray = .{
            .origin = .{
                Constant.toGeometry(view.eye[0]),
                Constant.toGeometry(view.eye[1]),
                Constant.toGeometry(view.eye[2]),
            },
            .direction = .{
                scale(level, arithmetic.cosine(view.yaw)),
                scale(level, arithmetic.sine(view.yaw)),
                arithmetic.sine(pitch),
            },
        },
        .view = self.input.view,
    };
}

fn scale(a: i32, b: i32) i32 {
    const bits = constant.format.direction;
    return @truncate((@as(i64, a) *% b +% (1 << (bits - 1))) >> bits);
}
