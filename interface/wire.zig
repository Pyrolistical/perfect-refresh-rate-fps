const std = @import("std");

pub const Kind = enum(u8) { batch = 1, setting = 2, snapshot = 3 };

pub const Key = packed struct(u8) {
    forward: bool = false,
    back: bool = false,
    left: bool = false,
    right: bool = false,
    trigger: bool = false,
    unused: u3 = 0,
};

pub const View = struct { snapshot: u32 = 0, elapsed: u32 = 0 };

pub const Input = struct {
    before: [2]i32 = .{ 0, 0 },
    after: [2]i32 = .{ 0, 0 },
    scale: u32 = 0,
    key: Key = .{},
    view: View = .{},
};

pub const State = struct {
    quantum: u32,
    position: [2]i64,
    velocity: [2]i64,
    yaw: u32,
    pitch: i32,
    cooldown: u32,
    shot: u32,
};

pub const Ray = struct { origin: [3]i32, direction: [3]i32 };

pub const Shot = struct { id: u32, quantum: u32, ray: Ray, view: View };

pub const Part = enum(u8) { none = 0, body = 1, head = 2, arena = 3 };

pub const Hit = struct { part: Part, distance: u32 };

pub const Pose = struct { eye: [3]i64, yaw: u32, pitch: i32 };

pub const Batch = struct { sent: u64, acknowledged: u32, first: u32, count: u32 };

pub const Setting = struct { tick: u32, latency: u32 };

pub const Echo = struct { sent: u64, received: u64, time: u64 };

pub const Dropped = struct { duplicate: u32, late: u32, refused: u32 };

pub const Decision = struct {
    shot: u32,
    quantum: u32,
    hit: Hit,
    asked: u32,
    granted: u32,
    target: [2]i64,
};

pub const decision_limit = 4;
pub const batch_limit = 1024;

pub const Snapshot = struct {
    id: u32,
    interval: u32,
    state: State,
    target: [2]i64,
    held: u32,
    slack: i32,
    echo: Echo,
    dropped: Dropped,
    count: u32,
};

pub const Malformed = error{Malformed};

pub fn size(comptime T: type) comptime_int {
    return switch (@typeInfo(T)) {
        .int => @sizeOf(T),
        .@"enum" => |info| size(info.tag_type),
        .array => |info| info.len * size(info.child),
        .@"struct" => |info| if (info.backing_integer) |Integer| size(Integer) else fields: {
            var total = 0;
            for (info.field_types) |Field| {
                total += size(Field);
            }
            break :fields total;
        },
        else => @compileError("no wire encoding for " ++ @typeName(T)),
    };
}

pub fn encode(comptime T: type, value: T, out: *[size(T)]u8) void {
    switch (@typeInfo(T)) {
        .int => std.mem.writeInt(T, out, value, .little),
        .@"enum" => |info| encode(info.tag_type, @backingInt(value), out),
        .array => |info| {
            for (value, 0..) |item, index| {
                encode(info.child, item, out[index * size(info.child) ..][0..size(info.child)]);
            }
        },
        .@"struct" => |info| {
            if (info.backing_integer) |Integer| {
                encode(Integer, @bitCast(value), out);
                return;
            }
            comptime var offset = 0;
            inline for (info.field_names, info.field_types) |name, Field| {
                encode(Field, @field(value, name), out[offset..][0..size(Field)]);
                offset += size(Field);
            }
        },
        else => unreachable,
    }
}

pub fn decode(comptime T: type, bytes: *const [size(T)]u8) Malformed!T {
    switch (@typeInfo(T)) {
        .int => return std.mem.readInt(T, bytes, .little),
        .@"enum" => |info| return std.enums.fromInt(T, try decode(info.tag_type, bytes)) orelse error.Malformed,
        .array => |info| {
            var value: T = undefined;
            for (&value, 0..) |*item, index| {
                item.* = try decode(info.child, bytes[index * size(info.child) ..][0..size(info.child)]);
            }
            return value;
        },
        .@"struct" => |info| {
            if (info.backing_integer) |Integer| {
                return @bitCast(try decode(Integer, bytes));
            }
            var value: T = undefined;
            comptime var offset = 0;
            inline for (info.field_names, info.field_types) |name, Field| {
                @field(value, name) = try decode(Field, bytes[offset..][0..size(Field)]);
                offset += size(Field);
            }
            return value;
        },
        else => unreachable,
    }
}

pub const Message = union(enum) {
    batch: struct { head: Batch, input: []const u8 },
    setting: Setting,

    pub fn at(input: []const u8, index: usize) Malformed!Input {
        return try decode(Input, input[index * size(Input) ..][0..size(Input)]);
    }
};

pub fn parse(bytes: []const u8) Malformed!Message {
    if (bytes.len == 0) {
        return error.Malformed;
    }
    const body = bytes[1..];
    switch (std.enums.fromInt(Kind, bytes[0]) orelse return error.Malformed) {
        .batch => {
            if (body.len < size(Batch)) {
                return error.Malformed;
            }
            const head: Batch = try decode(Batch, body[0..size(Batch)]);
            const input = body[size(Batch)..];
            if (head.count > batch_limit or input.len != head.count * size(Input)) {
                return error.Malformed;
            }
            return .{ .batch = .{ .head = head, .input = input } };
        },
        .setting => {
            if (body.len != size(Setting)) {
                return error.Malformed;
            }
            return .{ .setting = try decode(Setting, body[0..size(Setting)]) };
        },
        .snapshot => return error.Malformed,
    }
}

pub const snapshot_limit = 1 + size(Snapshot) + decision_limit * size(Decision);

pub fn writeSnapshot(snapshot: Snapshot, decision: []const Decision, out: *[snapshot_limit]u8) []const u8 {
    out[0] = @backingInt(Kind.snapshot);
    encode(Snapshot, snapshot, out[1..][0..size(Snapshot)]);
    var length: usize = 1 + size(Snapshot);
    for (decision) |item| {
        encode(Decision, item, out[length..][0..size(Decision)]);
        length += size(Decision);
    }
    return out[0..length];
}

pub fn hash(state: State) u64 {
    var bytes: [size(State)]u8 = undefined;
    encode(State, state, &bytes);
    return std.hash.Fnv1a_64.hash(&bytes);
}

pub fn interpolate(from: [2]i64, to: [2]i64, elapsed: u32, span: u32) [2]i64 {
    var value: [2]i64 = undefined;
    for (&value, from, to) |*item, start, end| {
        item.* = start +% @divTrunc((end -% start) *% elapsed, @max(span, 1));
    }
    return value;
}

test "every wire struct survives its own bytes" {
    inline for (.{ Input, State, Batch, Setting, Snapshot, Decision, Pose, Shot, Hit }) |T| {
        var bytes: [size(T)]u8 = @splat(1);
        const value: T = try decode(T, &bytes);
        var again: [size(T)]u8 = undefined;
        encode(T, value, &again);
        try std.testing.expectEqualSlices(u8, &bytes, &again);
    }
}

test "malformed messages are refused" {
    try std.testing.expectError(error.Malformed, parse(&.{}));
    try std.testing.expectError(error.Malformed, parse(&.{9}));
    try std.testing.expectError(error.Malformed, parse(&.{ 2, 0 }));
    try std.testing.expectError(error.Malformed, decode(Hit, &.{ 7, 0, 0, 0, 0 }));
}
