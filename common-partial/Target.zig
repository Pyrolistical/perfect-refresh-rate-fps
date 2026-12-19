const Constant = @import("../interface/constant.zig");

const target = Constant.constant.target;
const least = Constant.position(target.line.least);
const most = Constant.position(target.line.most);
const Self = @This();

x: i64,
step: i64,
random: u32,
left: u32,

pub fn init() Self {
    var self: Self = .{
        .x = Constant.position(target.start.x),
        .step = target.start.direction * Constant.velocity(target.speed),
        .random = target.reversal.seed,
        .left = 0,
    };
    self.draw();
    return self;
}

pub fn advance(self: *Self) void {
    const next = self.x +% self.step;
    if (self.left == 0 or next < least or next > most) {
        self.step = -%self.step;
        self.draw();
    }
    self.x +%= self.step;
    self.left -%= 1;
}

pub fn position(self: *const Self) [2]i64 {
    return .{ self.x, Constant.position(target.line.y) };
}

fn draw(self: *Self) void {
    self.random ^= self.random << 13;
    self.random ^= self.random >> 17;
    self.random ^= self.random << 5;
    self.left = target.reversal.least + self.random % (target.reversal.most - target.reversal.least + 1);
}
