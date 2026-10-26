/* ============================================================
   split-flap for SwiftUI — the Swift twin of split-flap.js: same
   drums, same timing, same retarget rule. iOS 17, macOS 14, watchOS 10.

   Each tile is four half-cards: the top half of the current character
   falls away (ease-in) revealing the next one, then the bottom half of
   the next one lands (ease-out, with a small bounce on the final flap).
   Tiles cycle forward through a drum, so A → D flips through B and C.

     SplitFlapText("HELLO")                                   Vestaboard drum
     SplitFlapText("12:00", drum: SplitFlap.digits, seps: ":")
     SplitFlapTile("A", drum: nil, flipMs: 320)               one flap, flip-clock style

   Changing the text retargets tiles mid-flap. A tile appears showing
   `from` (default: the drum's first character, so boards roll in) and
   flips to its character. Reduce Motion snaps straight to the target.
   Callers uppercase text for the Vestaboard drum; characters outside a
   drum are reached in one flap.
   ============================================================ */
import SwiftUI
import Observation

public enum SplitFlap {
    public static let vesta = Array(" ABCDEFGHIJKLMNOPQRSTUVWXYZ1234567890!@#$()-+&=;:'\"%,./?°")
    public static let digits = Array("0123456789")

    /// Characters a tile shows on its way from `from` to `to`, forward through the drum (ends with `to`).
    public static func path(_ from: Character, _ to: Character, _ drum: [Character]?) -> [Character] {
        if from == to { return [] }
        guard let drum, let i = drum.firstIndex(of: from), let j = drum.firstIndex(of: to) else { return [to] }
        var out: [Character] = [], k = i
        repeat { k = (k + 1) % drum.count; out.append(drum[k]) } while k != j
        return out
    }
}

/// Look of a tile, in fractions of its height (the JS --sf-* defaults: .8em × 1.18em).
public struct SplitFlapStyle {
    public var bg = Color(red: 0.11, green: 0.11, blue: 0.118)
    public var fg = Color(red: 0.957, green: 0.945, blue: 0.91)
    public var sepColor = Color.secondary
    public var width: CGFloat = 0.68
    public var fontSize: CGFloat = 0.85
    public var weight: Font.Weight = .bold
    public var design: Font.Design = .default
    public var condense: CGFloat = 0.8
    public var radius: CGFloat = 0.07
    public var split: CGFloat = 0.03
    public var splitColor = Color.black.opacity(0.65)
    public var perspective: CGFloat = 0.5
    public init() {}
}

/// A row of tiles; characters in `seps` render as plain separators.
public struct SplitFlapText: View {
    let text: String
    var drum: [Character]? = SplitFlap.vesta
    var flipMs = 70.0, stagger = 22.0, jitter = 40.0
    var seps = ""
    var from: Character?
    var height: CGFloat = 34
    var style = SplitFlapStyle()

    public init(_ text: String, drum: [Character]? = SplitFlap.vesta, flipMs: Double = 70, stagger: Double = 22,
                jitter: Double = 40, seps: String = "", from: Character? = nil, height: CGFloat = 34,
                style: SplitFlapStyle = SplitFlapStyle()) {
        self.text = text; self.drum = drum; self.flipMs = flipMs; self.stagger = stagger; self.jitter = jitter
        self.seps = seps; self.from = from; self.height = height; self.style = style
    }

    public var body: some View {
        HStack(spacing: height * 0.07) {
            ForEach(Array(text.enumerated()), id: \.offset) { i, c in
                if seps.contains(c) {
                    Text(String(c))
                        .font(.system(size: height * 0.5, weight: style.weight, design: style.design))
                        .foregroundStyle(style.sepColor)
                        .fixedSize()
                } else {
                    SplitFlapTile(c, drum: drum, flipMs: flipMs, delay: Double(i) * stagger + .random(in: 0...jitter),
                                  from: from, height: height, style: style)
                }
            }
        }
        .id(text.count)   // a new length is a new board, like the JS layout key
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(text)
    }
}

public struct SplitFlapTile: View {
    let char: Character
    let drum: [Character]?
    let flipMs: Double, delay: Double
    let height: CGFloat
    let style: SplitFlapStyle
    @State private var m: TileModel
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    public init(_ char: Character, drum: [Character]? = SplitFlap.vesta, flipMs: Double = 70, delay: Double = 0,
                from: Character? = nil, height: CGFloat = 34, style: SplitFlapStyle = SplitFlapStyle()) {
        self.char = char; self.drum = drum; self.flipMs = flipMs; self.delay = delay; self.height = height; self.style = style
        _m = State(initialValue: TileModel(from ?? drum?.first ?? char))
    }

    public var body: some View {
        VStack(spacing: 0) {
            ZStack {
                half(m.next, top: true)
                half(m.cur, top: true)
                    .rotation3DEffect(.degrees(m.fall), axis: (1, 0, 0), anchor: .bottom, perspective: style.perspective)
                    .opacity(m.falling ? 1 : 0)
            }
            .zIndex(1)
            ZStack {
                half(m.cur, top: false)
                half(m.next, top: false)
                    .rotation3DEffect(.degrees(m.land), axis: (1, 0, 0), anchor: .top, perspective: style.perspective)
                    .opacity(m.landing ? 1 : 0)
            }
        }
        .overlay(Rectangle().fill(style.splitColor).frame(height: max(1, height * style.split)))
        .shadow(color: .black.opacity(0.45), radius: height * 0.03, y: height * 0.03)
        .onAppear(perform: kick)
        .onChange(of: char, kick)
    }

    private func kick() { m.to(char, delay: delay, drum: drum, flipMs: reduceMotion ? 0 : flipMs) }

    private func half(_ c: Character, top: Bool) -> some View {
        let r = height * style.radius
        return Text(String(c))
            .font(.system(size: height * style.fontSize, weight: style.weight, design: style.design))
            .foregroundStyle(style.fg)
            .scaleEffect(x: style.condense, y: 1)
            .frame(width: height * style.width, height: height)
            .frame(width: height * style.width, height: height / 2, alignment: top ? .top : .bottom)
            .background(LinearGradient(colors: top ? [.white.opacity(0.07), .clear] : [.clear, .black.opacity(0.2)],
                                       startPoint: .top, endPoint: .bottom))
            .background(style.bg)
            .clipShape(UnevenRoundedRectangle(topLeadingRadius: top ? r : 0, bottomLeadingRadius: top ? 0 : r,
                                              bottomTrailingRadius: top ? 0 : r, topTrailingRadius: top ? r : 0))
    }
}

/// One tile's state and flip loop (the JS Tile class): retargets in place while running.
@MainActor @Observable
final class TileModel {
    var cur: Character
    var next: Character
    var fall = 0.0
    var land = 90.0
    var falling = false
    var landing = false
    @ObservationIgnored private var target: Character
    @ObservationIgnored private var running = false

    init(_ c: Character) { cur = c; next = c; target = c }

    func to(_ c: Character, delay: Double, drum: [Character]?, flipMs: Double) {
        target = c
        guard !running else { return }
        running = true
        Task { await run(delay: delay, drum: drum, T: flipMs) }
    }

    private func run(delay: Double, drum: [Character]?, T: Double) async {
        defer { running = false }   // same tick the loop sees cur == target, so a later to() always restarts it
        if delay > 0, T > 0, cur != target { await pause(delay) }
        while cur != target {
            if T <= 0 { cur = target; next = target; return }
            let n = SplitFlap.path(cur, target, drum)[0]
            await flip(n, last: n == target, T: T)
        }
    }

    private func flip(_ n: Character, last: Bool, T: Double) async {
        next = n; fall = 0; land = 90; falling = true; landing = true
        withAnimation(.timingCurve(0.5, 0, 1, 0.6, duration: T / 2000)) { fall = -90 }
        await pause(T / 2)
        falling = false
        if last {
            let L = T * 1.6
            withAnimation(.timingCurve(0.4, 0, 1, 1, duration: L * 0.55 / 1000)) { land = 0 }
            await pause(L * 0.55)
            withAnimation(.easeOut(duration: L * 0.2 / 1000)) { land = 16 }
            await pause(L * 0.2)
            withAnimation(.easeIn(duration: L * 0.25 / 1000)) { land = 0 }
            await pause(L * 0.25)
        } else {
            withAnimation(.timingCurve(0, 0.4, 0.5, 1, duration: T / 2000)) { land = 0 }
            await pause(T / 2)
        }
        cur = n; landing = false
    }

    private func pause(_ ms: Double) async { try? await Task.sleep(for: .milliseconds(ms)) }
}
