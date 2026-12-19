const MatchHost = @import("match-host/MatchHost.zig");
const wire = @import("interface/wire.zig");

const receive_limit = 1 + wire.size(wire.Batch) + wire.batch_limit * wire.size(wire.Input);

var buffer: [@max(receive_limit, wire.snapshot_limit)]u8 align(8) = @splat(0);
var core: MatchHost = undefined;

export fn exchange() [*]u8 {
    return &buffer;
}

export fn limit() u32 {
    return buffer.len;
}

export fn start(tick: u32) void {
    core = .init(tick);
}

export fn receive(time: u64, length: u32) u32 {
    if (length > receive_limit) {
        return 0;
    }
    core.receive(time, buffer[0..length]) catch return 0;
    return 1;
}

export fn advance(time: u64) void {
    core.advance(time);
}

export fn take() u32 {
    const bytes = core.take(buffer[0..wire.snapshot_limit]) orelse return 0;
    return @intCast(bytes.len);
}

export fn quantum() u32 {
    return core.state().quantum;
}

export fn hash() u64 {
    return wire.hash(core.state());
}
