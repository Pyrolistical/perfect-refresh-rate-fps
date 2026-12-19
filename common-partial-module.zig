const CommonPartial = @import("common-partial/CommonPartial.zig");
const wire = @import("interface/wire.zig");

const Aim = struct { ray: wire.Ray, target: [2]i64 };

var buffer: [256]u8 align(8) = @splat(0);
var partial: CommonPartial = .init();

fn read(comptime T: type) T {
    return wire.decode(T, buffer[0..wire.size(T)]) catch @trap();
}

fn write(comptime T: type, value: T) u32 {
    wire.encode(T, value, buffer[0..wire.size(T)]);
    return wire.size(T);
}

export fn exchange() [*]u8 {
    return &buffer;
}

export fn apply() void {
    partial.apply(read(wire.Input));
}

export fn advance(quantum: u32) void {
    partial.advance(quantum);
}

export fn pose() u32 {
    return write(wire.Pose, partial.pose());
}

export fn fired() u32 {
    const shot = partial.fired() orelse return 0;
    return write(wire.Shot, shot);
}

export fn evaluate() u32 {
    const aim = read(Aim);
    return write(wire.Hit, CommonPartial.evaluate(aim.ray, aim.target));
}

export fn interpolate(elapsed: u32, span: u32) u32 {
    const pair = read([2][2]i64);
    return write([2]i64, wire.interpolate(pair[0], pair[1], elapsed, span));
}

export fn serialize() u32 {
    return write(wire.State, partial.serialize());
}

export fn restore() void {
    partial.restore(read(wire.State));
}

export fn hash() u64 {
    return wire.hash(read(wire.State));
}
