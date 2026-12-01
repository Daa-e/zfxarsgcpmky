// 메모리 농장: C++ 코드로 드론을 움직여 농사를 짓는 게임. index.html 의 #/game 화면이다.
// 플레이어 코드 앞에 농장 헤더(C++)를 붙여 한 번 컴파일하고 실행한다. 헤더가 농장을 시뮬레이션하며
// @ 로 시작하는 줄로 사건을 출력하고, 여기서는 그 기록을 애니메이션으로 재생한다.
// 단계 정의와 채점(verdict)은 game-check.js 도 같이 쓴다.
(function () {

// 출력 형식: @M 틱 x y | @P 틱 x y 슬롯 | @H/@X 틱 x y 슬롯 | @N 틱 | @E 틱 코드 | @R x y | @D x y | @A 슬롯 | @Z 슬롯
//   @F x y 슬롯 (처음부터 익어 있는 작물) | @O x y (주문) | @S 흙지도 | @B 틱 출하누계 | @! 틱 코드 | @END 수확 버림 누수 틱 이유
const HEADER = String.raw`// ---- 메모리 농장 헤더 (게임이 자동으로 붙입니다) ----
#include <cstdio>
#include <cstdlib>
#include <cstddef>
#include <memory>
#include <utility>
#include <vector>
#include <functional>
#include <algorithm>

#define API_SIMPLE (STAGE <= 3 || STAGE == 6 || STAGE == 11)
#define API_RAW (STAGE == 4 || STAGE == 7)
#define API_UNIQUE (STAGE == 5 || STAGE == 8 || STAGE == 9)
#define API_SHARED (STAGE == 10)

enum Dir { North, East, South, West };
enum Soil { Wet, Dry };

struct Crop {
#if STAGE == 8
    virtual ~Crop() = default;          // 가상 소멸자
    virtual Soil likes() const = 0;     // 순수 가상 함수: 좋아하는 흙
#endif
#if STAGE == 10
    std::shared_ptr<Crop> link;         // 소유하며 가리킨다
    std::weak_ptr<Crop> weak_link;      // 소유하지 않고 가리킨다
#endif
    int id = 0;
    static void* operator new(std::size_t size);
    static void operator delete(void* p) noexcept;
};

namespace farm_ {
const int N = FARM_N;
struct Tile { int slot = -1; int planted = 0; int grow = 0; bool ripe = false; bool dead = false; };
Tile tiles[N][N];
alignas(16) unsigned char pool[FARM_POOL][64];
int state[FARM_POOL];
int where[FARM_POOL];
int tick = 0, px = 0, py = 0, got = 0, waste = 0;
long queries = 0;
unsigned seed = 20261201u;
#if STAGE == 6
const int ORDERS = 12;
int ox[ORDERS], oy[ORDERS], oi = 0, shown = -1;
#endif

int rnd() { seed = seed * 1103515245u + 12345u; return (int)((seed >> 16) & 0x7fff); }
Soil soil_at(int x, int y) { return (x * 3 + y * 5 + x * y) % 3 == 0 ? Dry : Wet; }

[[noreturn]] void finish(const char* why) {
    int leaks = 0;
    for (int i = 0; i < FARM_POOL; i++) if (state[i] == 1 && where[i] < 0) leaks++;
    std::printf("@END %d %d %d %d %s\n", got, waste, leaks, tick, why);
    std::fflush(stdout);
    std::_Exit(0);
}
[[noreturn]] void fatal(const char* code) { std::printf("@! %d %s\n", tick, code); finish("fatal"); }
void warn(const char* code) { std::printf("@E %d %s\n", tick, code); }
void query() { if (++queries > 1000000) fatal("loop"); }
void enter() { if (tick >= FARM_LIMIT) finish("time"); }
void advance() {
    tick++;
    for (int y = 0; y < N; y++)
        for (int x = 0; x < N; x++) {
            Tile& t = tiles[y][x];
            if (t.slot >= 0 && !t.ripe && !t.dead && tick - t.planted >= t.grow) {
                t.ripe = true;
                std::printf("@R %d %d\n", x, y);
            }
        }
}
int slot_of(const void* p) {
    for (int i = 0; i < FARM_POOL; i++) if (p == pool[i]) return i;
    return -1;
}
Tile& here() { return tiles[py][px]; }
void touch() { if (here().dead) fatal("dangling"); }
void put(int s) {
    Tile& t = here();
    t.slot = s; t.planted = tick; t.ripe = false; t.dead = false;
    t.grow = FARM_GROW_MIN + (FARM_GROW_RANGE > 0 ? rnd() % FARM_GROW_RANGE : 0);
    where[s] = py * N + px;
    std::printf("@P %d %d %d %d\n", tick, px, py, s);
}
int pick() {
    Tile& t = here();
    int s = t.slot;
    if (t.ripe) {
#if STAGE == 9
        reinterpret_cast<Crop*>(pool[s])->id = 1;   // 익은 작물 표시. 출하할 때 센다.
#else
        got++;
#endif
        std::printf("@H %d %d %d %d\n", tick, px, py, s);
    }
    else { waste++; std::printf("@X %d %d %d %d\n", tick, px, py, s); }
    t.slot = -1; t.ripe = false;
    where[s] = -1;
    return s;
}
void step(Dir d) {
    enter();
    if (d == East) px = (px + 1) % N;
    else if (d == West) px = (px + N - 1) % N;
    else if (d == South) py = (py + 1) % N;
    else py = (py + N - 1) % N;
    std::printf("@M %d %d %d\n", tick, px, py);
    advance();
}
}  // namespace farm_

void* Crop::operator new(std::size_t size) {
    using namespace farm_;
    if (size > sizeof(pool[0])) fatal("size");
    for (int i = 0; i < FARM_POOL; i++)
        if (state[i] == 0) { state[i] = 1; where[i] = -1; std::printf("@A %d\n", i); return pool[i]; }
    fatal("full");
}

void Crop::operator delete(void* p) noexcept {
    using namespace farm_;
    if (!p) return;
    int s = slot_of(p);
    if (s < 0) fatal("baddel");
    if (state[s] == 0) fatal("double");
    state[s] = 0;
    std::printf("@Z %d\n", s);
    if (where[s] >= 0) {   // 밭에 심어 둔 작물을 해제했다. 그 칸에는 해제된 주소만 남는다.
        tiles[where[s] / N][where[s] % N].dead = true;
        std::printf("@D %d %d\n", where[s] % N, where[s] / N);
        where[s] = -1;
    }
}

int get_x() { farm_::query(); return farm_::px; }
int get_y() { farm_::query(); return farm_::py; }
int world_size() { farm_::query(); return farm_::N; }
int get_tick() { farm_::query(); return farm_::tick; }
int harvested() { farm_::query(); return farm_::got; }
bool is_empty() { farm_::query(); return farm_::here().slot < 0; }
bool can_harvest() { farm_::query(); farm_::touch(); return farm_::here().slot >= 0 && farm_::here().ripe; }
Soil soil() { farm_::query(); return farm_::soil_at(farm_::px, farm_::py); }

#if STAGE == 11
void move(Dir) = delete;   // 이 단계에서는 sweep 으로만 움직입니다.
#else
void move(Dir d) { farm_::step(d); }
#endif

#if API_SIMPLE
void plant() {
    using namespace farm_;
    enter();
    if (here().slot >= 0) warn("occupied");
    else put(slot_of(new Crop));
    advance();
}
void harvest() {
    using namespace farm_;
    enter();
#if STAGE == 6
    if (here().slot >= 0 && oi < ORDERS && px == ox[oi] && py == oy[oi]) { Crop::operator delete(pool[pick()]); oi++; }
    else if (here().slot >= 0) { warn("order"); waste++; }
#else
    if (here().slot >= 0) Crop::operator delete(pool[pick()]);
#endif
    else std::printf("@N %d\n", tick);
    advance();
}
#endif

#if STAGE == 6
bool next_order(int& x, int& y) {
    using namespace farm_;
    query();
    if (oi >= ORDERS) return false;
    x = ox[oi]; y = oy[oi];
    if (shown != oi) { shown = oi; std::printf("@O %d %d\n", x, y); }
    return true;
}
#endif

#if API_RAW
void place(Crop* c) {
    using namespace farm_;
    enter();
    touch();
    if (!c) warn("null");
    else {
        int s = slot_of(c);
        if (s < 0 || state[s] == 0) fatal("notnew");
        if (where[s] >= 0) warn("placed");
        else if (here().slot >= 0) warn("occupied");
        else put(s);
    }
    advance();
}
Crop* take() {
    using namespace farm_;
    enter();
    touch();
    Crop* c = nullptr;
    if (here().slot >= 0) c = reinterpret_cast<Crop*>(pool[pick()]);
    else std::printf("@N %d\n", tick);
    advance();
    return c;
}
#endif

#if API_UNIQUE
void place(std::unique_ptr<Crop> c) {
    using namespace farm_;
    enter();
    touch();
    if (!c) warn("null");
    else if (slot_of(c.get()) < 0) fatal("notnew");
    else if (here().slot >= 0) warn("occupied");
#if STAGE == 8
    else if (c->likes() != soil_at(px, py)) { warn("soil"); waste++; }   // c 는 이 함수가 끝날 때 해제된다.
#endif
    else put(slot_of(c.release()));
    advance();
}
std::unique_ptr<Crop> take() {
    using namespace farm_;
    enter();
    touch();
    Crop* c = nullptr;
    if (here().slot >= 0) c = reinterpret_cast<Crop*>(pool[pick()]);
    else std::printf("@N %d\n", tick);
    advance();
    return std::unique_ptr<Crop>(c);
}
#endif

#if STAGE == 9
void ship(std::vector<std::unique_ptr<Crop>>& box) {
    using namespace farm_;
    enter();
    if (box.size() != 5) warn("box");
    else {
        for (auto& c : box) if (c && c->id == 1) got++;
        std::printf("@B %d %d\n", tick, got);
        box.clear();
    }
    advance();
}
#endif

#if API_SHARED
namespace farm_ { std::shared_ptr<Crop> held[N][N]; std::weak_ptr<Crop> last; }
void place(std::shared_ptr<Crop> c) {
    using namespace farm_;
    enter();
    if (!c) warn("null");
    else if (slot_of(c.get()) < 0) fatal("pool");
    else if (here().slot >= 0) warn("occupied");
    else if (where[slot_of(c.get())] >= 0) warn("placed");
    else {
        std::shared_ptr<Crop> L = last.lock();
        if (L && c->link != L && c->weak_link.lock() != L) warn("vine");
        else { held[py][px] = c; last = c; put(slot_of(c.get())); }
    }
    advance();
}
std::shared_ptr<Crop> take() {
    using namespace farm_;
    enter();
    std::shared_ptr<Crop> c;
    if (here().slot >= 0) { pick(); c = std::move(held[py][px]); }
    else std::printf("@N %d\n", tick);
    advance();
    return c;
}
#endif

#if STAGE == 11
struct Spot { int x, y; bool ripe, empty; };
std::vector<Spot> scan() {
    using namespace farm_;
    query();
    std::vector<Spot> v;
    for (int y = 0; y < N; y++)
        for (int x = 0; x < N; x++) v.push_back({x, y, tiles[y][x].slot >= 0 && tiles[y][x].ripe, tiles[y][x].slot < 0});
    return v;
}
void sweep(const std::function<void()>& work) {
    using namespace farm_;
    for (int i = 0; i < N * N; i++) {
        work();
        step(East);
        if (px == 0) step(South);
    }
}
#endif

void farm();

int main() {
    using namespace farm_;
    for (int i = 0; i < FARM_POOL; i++) where[i] = -1;
#if STAGE == 6
    for (int y = 0; y < N; y++)
        for (int x = 0; x < N; x++) {
            int s = slot_of(new Crop);
            tiles[y][x].slot = s; tiles[y][x].ripe = true; where[s] = y * N + x;
            std::printf("@F %d %d %d\n", x, y, s);
        }
    bool used[N * N] = {};
    for (int k = 0; k < ORDERS; k++) {
        int t = rnd() % (N * N);
        while (used[t]) t = (t + 1) % (N * N);
        used[t] = true; ox[k] = t % N; oy[k] = t / N;
    }
#endif
#if STAGE == 8
    std::printf("@S ");
    for (int y = 0; y < N; y++)
        for (int x = 0; x < N; x++) std::putchar(soil_at(x, y) == Dry ? 'D' : 'W');
    std::printf("\n");
#endif
    farm();
    finish("done");
}
// ---- 여기부터 내 코드 ----`;

const API_CHECK = `확인 (0틱)
  can_harvest()  is_empty()  harvested()
  get_x()  get_y()  world_size()  get_tick()`;
const API_MOVE = `이동 (1틱, 끝에서 한 칸 더 가면 반대편 끝으로)
  move(East)  move(West)  move(South)  move(North)`;
const API_COMMON = `${API_CHECK}\n${API_MOVE}`;
const API_FARM = `농사 (1틱)
  plant()     빈 칸에 씨앗 심기
  harvest()   작물 거두기 (덜 익었으면 버려짐)`;
const API_RAW = `메모리 (place, take 는 1틱)
  Crop* c = new Crop;   힙에 작물 만들기
  place(c);             지금 칸에 심기
  Crop* c = take();     지금 칸의 작물 꺼내기 (없으면 nullptr)
  delete c;             해제하기`;
const SWEEP = `
        for (int i = 0; i < n * n; i++) {
BODY
            move(East);
            if (get_x() == 0) move(South);
        }`;
// 밭을 한 바퀴씩 도는 farm(). 단계마다 칸에서 할 일(BODY)만 다르다.
const loop = (goal, body, before = '') => `void farm() {
    int n = world_size();${before}
    while (harvested() < ${goal}) {${SWEEP.replace('BODY', body)}
    }
}
`;

const STAGES = [
  { title: '첫 수확', learn: '함수 호출', n: 3, limit: 60, grow: [4, 0], pool: 64, goal: 3,
    text: '드론은 왼쪽 위 칸에서 출발합니다. <code>plant()</code> 로 씨앗을 심고, 익으면 <code>harvest()</code> 로 거둡니다. 행동 하나에 1틱이 들고, 씨앗은 심은 뒤 4틱이 지나면 익습니다.',
    api: `${API_COMMON}\n${API_FARM}`,
    starter: `// farm() 안에 드론이 할 일을 순서대로 씁니다.
void farm() {
    plant();
    move(East);
    // 여기에 이어서 쓰세요
}
`,
    hints: ['밭 가로가 3칸이라 <code>move(East)</code> 를 세 번 하면 처음 칸으로 돌아옵니다.',
      '세 칸에 먼저 다 심고 한 바퀴 돈 뒤에 거두면, 그동안 4틱이 넘게 지나 모두 익어 있습니다.',
      '심기 3번, 이동 3번, 거두기 3번, 그 사이 이동 2번이면 됩니다.'],
    answer: `void farm() {
    plant(); move(East);
    plant(); move(East);
    plant(); move(East);   // 한 바퀴 돌아 처음 칸으로
    harvest(); move(East);
    harvest(); move(East);
    harvest();
}
` },
  { title: '반복문', learn: 'while, for', n: 3, limit: 400, grow: [6, 0], pool: 64, goal: 30,
    text: '이번 목표는 30개입니다. 한 줄씩 쓰기에는 너무 많으니 <code>while</code> 이나 <code>for</code> 로 밭을 계속 돌게 하세요. <code>harvested()</code> 는 지금까지 거둔 개수를 돌려줍니다. 빈 칸에서 <code>harvest()</code> 를 부르면 1틱만 쓰고 아무 일도 없습니다. 씨앗은 6틱 뒤에 익습니다.',
    api: `${API_COMMON}\n${API_FARM}`,
    starter: `void farm() {
    while (harvested() < 30) {
        // 한 칸씩 돌면서 거두고 다시 심기
    }
}
`,
    hints: ['밭 전체를 한 바퀴 도는 데는 <code>for</code> 문이 편합니다. 칸 수는 <code>world_size() * world_size()</code> 입니다.',
      '<code>move(East)</code> 를 하다가 <code>get_x()</code> 가 0 이 되면 줄 끝을 넘어온 것입니다. 그때 <code>move(South)</code> 로 다음 줄로 내려가세요.',
      '한 칸에서 <code>harvest()</code> 다음에 <code>plant()</code> 를 하면 거두고 바로 다시 심습니다. 한 바퀴 도는 동안 6틱이 넘게 지나서 다음 바퀴에는 익어 있습니다.'],
    answer: `void farm() {
    int n = world_size();
    while (harvested() < 30) {
        for (int i = 0; i < n * n; i++) {
            harvest();   // 빈 칸이면 아무 일도 없습니다
            plant();
            move(East);
            if (get_x() == 0) move(South);   // 줄 끝에서 다음 줄로
        }
    }
}
` },
  { title: '조건문', learn: 'if', n: 4, limit: 600, grow: [10, 50], pool: 64, goal: 40,
    text: '이제 작물마다 익는 시간이 10틱에서 59틱 사이로 다릅니다. 덜 익은 작물을 거두면 버려지고 실패입니다. <code>can_harvest()</code> 로 익었는지 보고, <code>is_empty()</code> 로 빈 칸에만 심으세요. 확인 함수는 틱이 들지 않습니다.',
    api: `${API_COMMON}\n${API_FARM}`,
    starter: loop(40, `            // 익었으면 거두고, 비었으면 심기`),
    hints: ['2단계처럼 무조건 <code>harvest()</code> 하면 덜 익은 작물까지 거둬 버립니다.',
      '<code>if (can_harvest())</code> 일 때만 거두고, 덜 익었으면 그냥 지나가세요.',
      '거둔 뒤에는 칸이 비니까 <code>if (is_empty()) plant();</code> 를 그 다음 줄에 두면 거둔 칸과 처음부터 빈 칸 모두 심어집니다.'],
    answer: loop(40, `            if (can_harvest()) harvest();
            if (is_empty()) plant();`) },
  { title: 'new 와 delete', learn: '동적 할당', n: 4, limit: 600, grow: [10, 50], pool: 24, goal: 20, heap: true,
    text: '이제 <code>plant()</code> 와 <code>harvest()</code> 가 없습니다. 작물은 힙에 직접 만듭니다. <code>new Crop</code> 으로 만들어 <code>place(c)</code> 로 심고, <code>take()</code> 로 꺼낸 작물은 <code>delete</code> 로 해제하세요. 해제하지 않은 작물은 잡초(누수)가 되어 힙 칸을 차지하고, 힙 24칸이 가득 차면 농장이 멈춥니다. 심어 둔 작물을 delete 하면 그 칸에는 해제된 주소만 남고(댕글링 포인터), 그 칸을 다시 건드리면 크래시입니다.',
    api: `${API_COMMON}\n${API_RAW}`,
    starter: loop(20, `            if (can_harvest()) {
                Crop* c = take();
                // TODO: 꺼낸 작물 해제하기
            }
            if (is_empty()) {
                // TODO: new 로 작물을 만들어 심기
            }`),
    hints: ['<code>take()</code> 로 꺼낸 작물은 이제 내 책임입니다. 다 쓰면 <code>delete c;</code> 로 힙 자리를 돌려주세요.',
      '심을 때는 <code>place(new Crop);</code> 처럼 만들자마자 넘겨도 됩니다. 밭에 심긴 동안은 밭이 그 작물을 쓰고 있습니다.',
      '심어 둔 작물을 delete 하면 안 됩니다. 밭에는 해제된 주소만 남아 댕글링 포인터가 됩니다. delete 는 take() 로 꺼낸 뒤에 한 번만 하세요.'],
    answer: loop(20, `            if (can_harvest()) {
                Crop* c = take();
                delete c;            // 꺼낸 작물은 내가 해제
            }
            if (is_empty()) {
                place(new Crop);     // 심은 동안은 밭이 소유
            }`) },
  { title: '스마트 포인터', learn: 'unique_ptr, move', n: 4, limit: 800, grow: [10, 50], pool: 24, goal: 40, heap: true,
    text: '이제 <code>take()</code> 가 <code>std::unique_ptr&lt;Crop&gt;</code> 을 돌려줍니다. unique_ptr 은 범위를 벗어나면 스스로 delete 합니다(RAII). 심을 때는 <code>std::make_unique&lt;Crop&gt;()</code> 를 <code>place</code> 에 넘기세요. 변수에 담았다면 복사가 안 되므로 <code>std::move</code> 로 소유권을 넘겨야 합니다.',
    api: `${API_COMMON}
스마트 포인터 (place, take 는 1틱)
  place(std::make_unique<Crop>());
  std::unique_ptr<Crop> c = take();   (없으면 빈 unique_ptr)
  place(std::move(c));`,
    starter: loop(40, `            if (can_harvest()) {
                take();   // 돌려받은 unique_ptr 은 이 줄이 끝나면 스스로 해제됩니다
            }
            if (is_empty()) {
                auto c = std::make_unique<Crop>();
                // TODO: c 의 소유권을 place 에 넘기기
            }`),
    hints: ['<code>place(c);</code> 라고 쓰면 unique_ptr 을 복사하려는 것이라 컴파일 오류가 납니다. 오류 메시지의 deleted function 이 바로 복사 생성자입니다.',
      '<code>std::move(c)</code> 로 넘기면 소유권이 place 로 옮겨가고, c 는 빈 포인터가 됩니다.',
      '<code>take()</code> 의 결과를 변수에 담지 않으면 그 줄이 끝날 때 임시 unique_ptr 이 사라지면서 delete 가 저절로 됩니다.'],
    answer: loop(40, `            if (can_harvest()) {
                take();   // 돌려받은 unique_ptr 은 이 줄이 끝나면 스스로 해제됩니다
            }
            if (is_empty()) {
                auto c = std::make_unique<Crop>();
                place(std::move(c));   // 소유권을 밭으로 넘김
            }`) },
  { title: '함수와 참조', learn: '함수 만들기, int&', n: 5, limit: 110, grow: [0, 0], pool: 64, goal: 12,
    text: '밭 25칸에 이미 다 익은 작물이 있습니다. 손님 주문이 하나씩 들어오고, 주문받은 칸(노란 칸)만 거둬야 합니다. <code>next_order(x, y)</code> 는 참조 매개변수 <code>int&amp;</code> 로 주문 칸 좌표를 내 변수에 써 줍니다. 칸을 하나하나 다 돌면 시간이 모자라니, 좌표로 곧장 가는 함수 <code>go_to(x, y)</code> 를 직접 만들어 쓰세요. 주문받지 않은 칸을 거두면 실수입니다.',
    api: `${API_COMMON}\n${API_FARM}
주문 (0틱)
  bool next_order(int& x, int& y)   다음 주문 칸을 x, y 에 넣어 줌. 주문이 다 끝나면 false`,
    starter: `// 원하는 칸으로 곧장 가는 함수를 직접 만듭니다.
void go_to(int x, int y) {
    // TODO: get_x(), get_y() 와 move 로 (x, y) 까지 가기
}

void farm() {
    int x, y;
    while (next_order(x, y)) {   // x, y 에 주문 칸이 들어옵니다
        go_to(x, y);
        harvest();
    }
}
`,
    hints: ['<code>next_order</code> 의 선언은 <code>bool next_order(int&amp; x, int&amp; y)</code> 입니다. 참조로 받기 때문에 함수 안에서 바꾼 값이 내 변수 x, y 에 그대로 남습니다.',
      'go_to 안에서 <code>while (get_x() &lt; x) move(East);</code> 처럼 좌표가 같아질 때까지 움직이면 됩니다. x 가 더 작을 때는 West 입니다.',
      'y 도 똑같이 South 와 North 로 맞추세요. 함수 하나에 while 네 개면 됩니다.'],
    answer: `void go_to(int x, int y) {
    while (get_x() < x) move(East);
    while (get_x() > x) move(West);
    while (get_y() < y) move(South);
    while (get_y() > y) move(North);
}

void farm() {
    int x, y;
    while (next_order(x, y)) {   // 참조로 받은 x, y 에 주문 칸이 들어옴
        go_to(x, y);
        harvest();
    }
}
` },
  { title: '소멸자와 RAII', learn: '클래스, 소멸자', n: 4, limit: 700, grow: [10, 50], pool: 24, goal: 25, heap: true,
    text: 'new 와 delete 를 다시 씁니다. 다만 이번에는 <code>delete</code> 를 소멸자 안에만 쓸 수 있습니다. 꺼낸 작물을 담는 바구니 클래스를 만들고, 바구니가 범위를 벗어날 때 소멸자가 delete 하게 하세요. 자원의 해제를 객체의 수명에 묶는 이 방식이 RAII 이고, unique_ptr 도 속은 이렇게 생겼습니다. 시작 코드를 그대로 돌리면 누수로 힙이 가득 찹니다.',
    api: `${API_COMMON}\n${API_RAW}
규칙
  delete 는 소멸자 ~이름() { ... } 안에만 쓸 수 있음`,
    starter: `struct Basket {
    Crop* c;
    // TODO: 소멸자 ~Basket() 에서 c 해제하기
};

${loop(25, `            if (can_harvest()) {
                Basket b{take()};
            }
            if (is_empty()) place(new Crop);`)}`,
    hints: ['소멸자는 <code>~Basket() { ... }</code> 처럼 클래스 이름 앞에 ~ 를 붙여 만듭니다. 객체가 범위를 벗어날 때 저절로 불립니다.',
      '<code>Basket b{take()};</code> 는 if 블록의 } 에서 사라집니다. 그때 소멸자가 <code>delete c;</code> 를 하면 됩니다.',
      '바구니를 <code>Basket b2 = b;</code> 처럼 복사하면 두 바구니가 같은 작물을 delete 해서 이중 해제가 납니다. 소멸자를 직접 만들면 복사도 챙겨야 한다는 것이 3의 법칙입니다.'],
    answer: `struct Basket {
    Crop* c;
    ~Basket() { delete c; }   // 바구니가 사라질 때 저절로 해제
};

${loop(25, `            if (can_harvest()) {
                Basket b{take()};   // 이 블록의 } 에서 소멸자가 불림
            }
            if (is_empty()) place(new Crop);`)}`,
    rule: code => /\bdelete\b/.test(code.replace(/\/\/.*|\/\*[\s\S]*?\*\//g, '')
      .replace(/~\s*\w+\s*\(\s*\)\s*(?:noexcept\s*)?\{[^{}]*\}/g, '').replace(/=\s*delete\b/g, ''))
      ? 'delete 는 소멸자 안에서만 쓸 수 있습니다. farm() 이나 다른 함수에 쓴 delete 를 소멸자로 옮기세요.' : '' },
  { title: '상속과 가상 함수', learn: 'virtual, override', n: 4, limit: 800, grow: [10, 50], pool: 24, goal: 40, heap: true,
    text: '이제 작물 종류가 둘입니다. 칸마다 흙이 촉촉하거나(Wet) 말라 있고(Dry, 모래색 칸), 당근은 촉촉한 흙, 호박은 마른 흙에서만 자랍니다. 헤더의 <code>Crop</code> 은 순수 가상 함수 <code>likes()</code> 를 가진 추상 클래스라 바로 만들 수 없습니다. <code>Crop</code> 을 상속받아 <code>Carrot</code> 과 <code>Pumpkin</code> 을 만들고 <code>likes()</code> 를 override 하세요. 농장은 <code>Crop</code> 포인터로 <code>likes()</code> 를 불러 맞는 흙인지 봅니다. 맞지 않는 흙에 심으면 시들어 실수가 됩니다.',
    api: `${API_COMMON}
  soil()   지금 칸의 흙 (Wet 또는 Dry), 0틱
헤더의 Crop (고칠 수 없음)
  struct Crop {
      virtual ~Crop();
      virtual Soil likes() const = 0;   좋아하는 흙
  };
스마트 포인터 (place, take 는 1틱)
  place(std::make_unique<Carrot>());
  std::unique_ptr<Crop> c = take();`,
    starter: `struct Carrot : Crop {
    Soil likes() const override { return Wet; }
};
// TODO: 마른 흙(Dry)을 좋아하는 Pumpkin 만들기

${loop(40, `            if (can_harvest()) take();
            if (is_empty()) {
                // TODO: soil() 을 보고 맞는 작물 심기
                place(std::make_unique<Carrot>());
            }`)}`,
    hints: ['Pumpkin 은 Carrot 과 모양이 같고 <code>return Dry;</code> 만 다릅니다.',
      '<code>if (soil() == Dry)</code> 로 나눠 심으세요. <code>std::make_unique&lt;Pumpkin&gt;()</code> 은 <code>std::unique_ptr&lt;Crop&gt;</code> 으로 저절로 바뀌어 place 에 들어갑니다.',
      '헤더의 Crop 소멸자는 virtual 입니다. 그래서 농장이 Crop 포인터로 지워도 Pumpkin 의 소멸자까지 불립니다. 가상 소멸자가 없으면 파생 클래스 쪽 정리가 빠집니다.'],
    answer: `struct Carrot : Crop {
    Soil likes() const override { return Wet; }
};
struct Pumpkin : Crop {
    Soil likes() const override { return Dry; }
};

${loop(40, `            if (can_harvest()) take();
            if (is_empty()) {
                if (soil() == Dry) place(std::make_unique<Pumpkin>());
                else place(std::make_unique<Carrot>());
            }`)}` },
  { title: 'STL 컨테이너', learn: 'vector, 소유권 이동', n: 4, limit: 900, grow: [10, 50], pool: 24, goal: 40, heap: true, ship: true,
    text: '이제 거둔 작물을 상자에 모아 출하합니다. 상자는 <code>std::vector&lt;std::unique_ptr&lt;Crop&gt;&gt;</code> 이고, <code>ship(box)</code> 는 상자에 정확히 5개가 있을 때만 트럭에 싣고 상자를 비웁니다. 이 단계의 <code>harvested()</code> 는 출하한 익은 작물 수입니다. unique_ptr 은 복사할 수 없으니 vector 에 넣을 때도 소유권을 옮겨야 합니다.',
    api: `${API_COMMON}
스마트 포인터 (place, take 는 1틱)
  place(std::make_unique<Crop>());
  std::unique_ptr<Crop> c = take();
출하 (1틱)
  ship(box)   상자에 정확히 5개가 있으면 출하하고 box 를 비움
              선언: void ship(std::vector<std::unique_ptr<Crop>>& box)`,
    starter: loop(40, `            if (can_harvest()) {
                std::unique_ptr<Crop> c = take();
                box.push_back(c);   // 컴파일 오류가 납니다. 왜일까요?
                // TODO: 5개가 모이면 출하
            }
            if (is_empty()) place(std::make_unique<Crop>());`, `
    std::vector<std::unique_ptr<Crop>> box;   // 출하 상자`),
    hints: ['<code>box.push_back(c)</code> 는 c 를 복사하려고 해서 안 됩니다. <code>box.push_back(std::move(c))</code> 로 옮기세요. <code>box.push_back(take())</code> 처럼 임시 값을 바로 넣어도 됩니다.',
      '넣은 직후에 <code>if (box.size() == 5) ship(box);</code> 를 두면 됩니다.',
      'ship 은 상자를 참조(<code>&amp;</code>)로 받아서 내 box 를 직접 비웁니다. 비워진 작물은 vector 안의 unique_ptr 이 delete 합니다.'],
    answer: loop(40, `            if (can_harvest()) {
                box.push_back(take());            // 임시 unique_ptr 이 vector 로 옮겨짐
                if (box.size() == 5) ship(box);
            }
            if (is_empty()) place(std::make_unique<Crop>());`, `
    std::vector<std::unique_ptr<Crop>> box;   // 출하 상자`) },
  { title: 'shared_ptr 과 weak_ptr', learn: '공유 소유, 순환 참조', n: 4, limit: 800, grow: [10, 50], pool: 24, goal: 30, heap: true,
    text: '이번 작물은 덩굴이라, 새로 심는 작물이 바로 전에 심은 작물과 이어져 있어야 합니다. 헤더의 Crop 에는 <code>std::shared_ptr&lt;Crop&gt; link</code> 와 <code>std::weak_ptr&lt;Crop&gt; weak_link</code> 가 있습니다. 시작 코드는 link 로 이었는데, 실행하면 거둔 작물이 해제되지 않고 힙이 가득 찹니다. 왜 그런지 찾아 고치세요.',
    api: `${API_COMMON}
헤더의 Crop
  struct Crop {
      std::shared_ptr<Crop> link;      소유하며 가리킴
      std::weak_ptr<Crop> weak_link;   소유하지 않고 가리킴
  };
공유 포인터 (place, take 는 1틱)
  std::shared_ptr<Crop> c(new Crop);   (make_shared 는 농장 힙을 쓰지 않아 안 됩니다)
  place(c);
  std::shared_ptr<Crop> c = take();`,
    starter: loop(30, `            if (can_harvest()) take();
            if (is_empty()) {
                std::shared_ptr<Crop> c(new Crop);
                c->link = prev;   // 전 작물과 잇기
                place(c);
                prev = c;
            }`, `
    std::shared_ptr<Crop> prev;   // 바로 전에 심은 작물`),
    hints: ['shared_ptr 은 가리키는 동안 그 작물을 살려 둡니다. 새 작물이 전 작물을, 전 작물이 그 전 작물을 붙잡고 있어서 처음 심은 작물까지 하나도 해제되지 않습니다.',
      '잇기만 하고 소유하지 않으려면 <code>weak_ptr</code> 를 씁니다. <code>c-&gt;weak_link = prev;</code> 로 바꿔 보세요.',
      '두 작물이 서로를 shared_ptr 로 가리키면(순환 참조) 둘 다 영원히 해제되지 않습니다. 한쪽을 weak_ptr 로 두는 것이 정석입니다.'],
    answer: loop(30, `            if (can_harvest()) take();
            if (is_empty()) {
                std::shared_ptr<Crop> c(new Crop);
                c->weak_link = prev;   // 소유하지 않고 잇기
                place(c);
                prev = c;
            }`, `
    std::shared_ptr<Crop> prev;   // 바로 전에 심은 작물`) },
  { title: '람다와 알고리즘', learn: 'lambda, count_if', n: 5, limit: 900, grow: [20, 100], pool: 64, goal: 60,
    text: '이번 단계에서는 <code>move</code> 를 쓸 수 없습니다. 작물은 20틱에서 119틱 사이에 익습니다. 대신 <code>sweep(함수)</code> 가 밭 전체를 한 바퀴 돌며 칸마다 내가 넘긴 함수를 불러 줍니다. 함수를 따로 만들지 말고 람다로 바로 넘기세요. 람다가 바깥 변수를 바꾸려면 <code>[&amp;]</code> 로 참조 캡처해야 합니다. <code>scan()</code> 이 주는 vector 에 <code>std::count_if</code> 를 쓰면 익은 칸 수도 셀 수 있습니다.',
    api: `${API_CHECK}\n${API_FARM}
이동
  move 는 쓸 수 없음
  sweep(함수)   밭 전체를 한 바퀴 돌며 칸마다 함수를 부름 (이동마다 1틱)
분석 (0틱)
  std::vector<Spot> scan()   모든 칸 정보. Spot 은 x, y, ripe, empty`,
    starter: `void farm() {
    while (harvested() < 60) {
        int reaped = 0;
        sweep([] {
            // TODO: 익었으면 거두고 reaped 를 1 늘리기, 비었으면 심기
        });
        std::printf("lap %d\\n", reaped);
    }
}
`,
    hints: ['sweep 에 넘기는 람다 안에서 <code>can_harvest()</code>, <code>harvest()</code>, <code>is_empty()</code>, <code>plant()</code> 를 그대로 부를 수 있습니다.',
      '<code>[]</code> 는 아무것도 캡처하지 않아서 reaped 를 쓸 수 없습니다. <code>[&amp;]</code> 로 바꾸면 바깥 변수를 참조로 붙잡습니다.',
      '<code>std::count_if(v.begin(), v.end(), [](const Spot&amp; s) { return s.ripe; })</code> 는 익은 칸 수를 셉니다. 조건을 람다로 넘기는 것이 STL 알고리즘의 기본 모양입니다.'],
    answer: `void farm() {
    while (harvested() < 60) {
        std::vector<Spot> v = scan();
        int ripe = std::count_if(v.begin(), v.end(), [](const Spot& s) { return s.ripe; });
        int reaped = 0;
        sweep([&] {                      // reaped 를 참조로 캡처
            if (can_harvest()) { harvest(); reaped++; }
            if (is_empty()) plant();
        });
        std::printf("lap: ripe %d, reaped %d\\n", ripe, reaped);
    }
}
` },
];
STAGES.forEach((s, i) => { s.no = i + 1; s.reward = 10 * (i + 1); });

// 자유 농장 업그레이드. vals[레벨] 이 지금 값, costs[레벨] 이 다음 레벨 값이다.
const UPS = [
  { key: 'size', icon: '🧱', name: '밭 넓히기', vals: [3, 4, 5, 6, 7, 8], costs: [20, 60, 150, 400, 1000], fmt: v => `${v}×${v}칸` },
  { key: 'grow', icon: '🧪', name: '비료', vals: [[12, 30], [9, 20], [6, 12], [4, 6], [2, 3]], costs: [30, 100, 300, 800], fmt: v => `${v[0]}~${v[0] + v[1] - 1}틱에 익음` },
  { key: 'time', icon: '🔋', name: '배터리', vals: [300, 500, 800, 1300, 2000], costs: [25, 80, 250, 700], fmt: v => `${v}틱 작업` },
  { key: 'yield', icon: '🧬', name: '품종 개량', vals: [1, 2, 3, 5, 8], costs: [50, 200, 600, 1500], fmt: v => `수확 1개에 당근 ${v}개` },
];

const FREE_STARTER = `// 자유 농장: 시간이 다 될 때까지 거둔 만큼 당근이 창고에 쌓입니다.
void farm() {
    int n = world_size();
    while (true) {
        for (int i = 0; i < n * n; i++) {
            if (can_harvest()) harvest();
            if (is_empty()) plant();
            move(East);
            if (get_x() == 0) move(South);
        }
    }
}
`;

function freeStage(lv) {
  const v = k => { const u = UPS.find(x => x.key === k); return u.vals[Math.min(lv(k), u.vals.length - 1)]; };
  const n = v('size');
  return { title: '자유 농장', learn: '자동화', no: 3, free: true, n, limit: v('time'), grow: v('grow'), pool: n * n + 8, goal: 0, mult: v('yield'),
    text: '배운 것으로 마음껏 농사짓는 곳입니다. 시간이 다 될 때까지 거둔 만큼 당근이 창고에 쌓이고, 당근으로 농장을 키울 수 있습니다. 밭이 넓어지고 작물이 빨리 자랄수록 코드를 어떻게 짜느냐에 따라 수확량이 크게 달라집니다. 덜 익은 작물은 당근이 되지 않습니다.',
    api: `${API_COMMON}\n${API_FARM}`, starter: FREE_STARTER };
}

const MSG = {
  occupied: '이미 작물이 있는 칸에 심으려 했습니다.',
  null: '빈 포인터를 심으려 했습니다.',
  placed: '이미 다른 칸에 심은 작물을 또 심으려 했습니다.',
  notnew: 'new 로 만들지 않았거나 이미 delete 한 포인터를 심으려 했습니다.',
  dangling: 'delete 한 작물이 남아 있는 칸(댕글링 포인터)을 건드렸습니다. 실제 C++ 이라면 정의되지 않은 동작입니다.',
  double: '같은 작물을 두 번 delete 했습니다(이중 해제).',
  baddel: 'new 로 만들지 않은 Crop 을 delete 했습니다.',
  full: '힙이 가득 찼습니다. 해제되지 않은 작물(누수)이 쌓였습니다.',
  size: '농장 힙 한 칸(64바이트)보다 큰 작물은 만들 수 없습니다.',
  loop: '행동 없이 확인 함수만 계속 부르고 있습니다. 반복문 안에서 move 같은 행동을 하는지 확인하세요.',
  order: '주문받지 않은 칸에서 harvest() 를 했습니다.',
  soil: '작물이 싫어하는 흙에 심어서 시들었습니다.',
  box: '상자에 정확히 5개가 있을 때만 출하할 수 있습니다.',
  vine: '새 작물이 바로 전에 심은 작물과 이어져 있지 않습니다. link 나 weak_link 로 이어 주세요.',
  pool: '농장 힙에 없는 작물입니다. make_shared 는 농장 힙을 쓰지 않으니 std::shared_ptr<Crop>(new Crop) 으로 만드세요.',
};
const WASTE_CODES = ['order', 'soil'];

// 플레이어 코드 앞에 단계 설정과 헤더를 붙인다. offset 은 플레이어 코드 1번 줄 앞의 줄 수다.
function source(s, code) {
  const pre = `#define STAGE ${s.no}\n#define FARM_N ${s.n}\n#define FARM_LIMIT ${s.limit}\n#define FARM_GROW_MIN ${s.grow[0]}\n#define FARM_GROW_RANGE ${s.grow[1]}\n#define FARM_POOL ${s.pool}\n${HEADER}\n`;
  return { text: pre + code, offset: pre.split('\n').length - 1 };
}

function parse(stdout) {
  const events = [], out = [];
  for (const line of String(stdout).replace(/\r/g, '').split('\n')) {
    if (line[0] === '@') events.push(line.slice(1).trim().split(/\s+/));
    else out.push(line);
  }
  while (out.length && !out[out.length - 1].trim()) out.pop();
  return { events, out };
}

// END 사건으로 클리어 여부를 정한다.
function verdict(s, end) {
  if (!end) return { ok: false, msg: '프로그램이 중간에 멈췄습니다.' };
  const [, got, waste, leaks, tick, why] = end;
  if (why === 'fatal') return { ok: false, msg: '크래시로 농장이 멈췄습니다.' };
  if (s.free) return { ok: true, msg: `${tick}틱 동안 ${got}개를 거둬 당근 ${got * s.mult}개를 창고에 넣었습니다.` };
  if (why === 'time') return { ok: false, msg: `${s.limit}틱 안에 farm() 이 끝나지 않았습니다. 목표를 채우면 반복문을 빠져나오세요.` };
  const bad = [];
  if (+got < s.goal) bad.push(`${s.ship ? '출하가' : '수확이'} ${got}개로 목표 ${s.goal}개에 못 미칩니다.`);
  if (+waste > 0) bad.push(`덜 익은 작물을 거두거나 규칙을 어겨 ${waste}번 실수했습니다.`);
  if (+leaks > 0) bad.push(`해제되지 않은 작물 ${leaks}개가 남았습니다(누수).`);
  return bad.length ? { ok: false, msg: bad.join(' ') } : { ok: true, msg: `${got}개를 ${tick}틱 만에 ${s.ship ? '출하했' : '거뒀'}습니다.` };
}

if (typeof window === 'undefined') { module.exports = { STAGES, MSG, source, parse, verdict, freeStage }; return; }

/* ---- 화면 ---- */
const SPEEDS = [['느리게', 1, 200], ['보통', 1, 60], ['빠르게', 4, 16], ['결과만', 0, 0]];
const FREE = STAGES.length;   // 탭 번호로 쓰는 자유 농장 자리
let cur = null, token = 0;
const num = k => +(store.get(k) || 0);
const bank = () => num('game:bank');
const addBank = d => store.set('game:bank', String(bank() + d));
const lv = k => num(`game:up:${k}`);
const cleared = i => store.get(`game:clear:${i}`) === '1';
const open = i => i === 0 || (i === FREE ? cleared(2) : cleared(i - 1));
const S = () => cur === FREE ? freeStage(lv) : STAGES[cur];
const sleep = ms => new Promise(r => setTimeout(r, ms));

function style() {
  if (document.getElementById('game-style')) return;
  const st = document.createElement('style');
  st.id = 'game-style';
  st.textContent = `.ghead{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
  .ghead h1{margin:0}
  .gbank{font-size:17px;padding:6px 14px;border:1px solid var(--line);border-radius:999px;background:var(--panel);white-space:nowrap}
  .gbank b{font-size:19px}
  .gbank.pop{animation:gpop .6s}
  @keyframes gpop{40%{transform:scale(1.18);border-color:var(--ok)}}
  .gtabs{display:flex;gap:6px;flex-wrap:wrap;margin:12px 0}
  .gtabs .chip:disabled{opacity:.45;cursor:default}
  .gshop{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:8px;margin:10px 0 14px}
  .gup{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 12px;border:1px solid var(--line);border-radius:10px;font-size:14.5px;line-height:1.5}
  .gup .btn{white-space:nowrap}
  .ghints li{margin:4px 0}
  .gfield{display:flex;gap:20px;align-items:flex-start;flex-wrap:wrap;margin:16px 0 6px}
  .gboard{width:min(100%,360px);display:flex;justify-content:center;perspective:1100px;padding:8px 0}
  .ggrid{display:grid;gap:4px;width:min(60vw,230px);transform:rotateX(55deg) rotateZ(45deg);transform-style:preserve-3d}
  .gc{aspect-ratio:1;border-radius:4px;background:#86ad55;position:relative;transform-style:preserve-3d;line-height:1;
    box-shadow:1px 1px 0 #5e4027,2px 2px 0 #5e4027,3px 3px 0 #5e4027,4px 4px 0 #5e4027,5px 5px 0 #4d331f,6px 6px 0 #4d331f}
  .gc.sand{background:#d9c07a}
  .gc.soil{background:#9a6a3e}
  .gc.sand.soil{background:#c0904f}
  .gc.dead{background:#7d5a6e}
  .gc.ord{background:#f1c232}
  .gc.me{outline:3px solid var(--accent);outline-offset:-3px}
  .gc .sp,.gc.me::after{position:absolute;left:0;right:0;bottom:50%;text-align:center;font-size:calc(min(60vw,230px) / var(--n) * .55);transform-origin:50% 100%;transform:rotateZ(-45deg) rotateX(-55deg)}
  .gc.me::after{content:"🤖";font-size:calc(min(60vw,230px) / var(--n) * .42);transform:translateZ(calc(min(60vw,230px) / var(--n) * .6)) rotateZ(-45deg) rotateX(-55deg);filter:drop-shadow(0 6px 3px rgba(0,0,0,.35))}
  .gstat{font-size:15px;line-height:1.9;min-width:130px}
  .gheap{display:flex;flex-wrap:wrap;gap:4px;margin-bottom:4px}
  .hs{width:30px;height:30px;border:1px solid var(--line);border-radius:6px;display:flex;align-items:center;justify-content:center;font-size:16px}
  .hs.tile{background:color-mix(in srgb,var(--ok) 20%,transparent)}
  .hs.hand{background:color-mix(in srgb,#e8c96a 40%,transparent)}
  .hs.leak{background:color-mix(in srgb,var(--bad) 25%,transparent);border-color:var(--bad)}
  #gspeed{border:1px solid var(--line);background:var(--panel);color:var(--fg);border-radius:9px;padding:7px 10px;font:inherit;font-size:14.5px}`;
  document.head.appendChild(st);
}

function bankUI(pop) {
  const b = document.getElementById('gbank');
  if (!b) return;
  b.innerHTML = `🥕 <b>${bank().toLocaleString()}</b>`;
  if (pop) { b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); }
}

function fresh() {
  const s = S();
  return { tick: 0, x: 0, y: 0, got: 0, waste: 0, tiles: Array(s.n * s.n).fill(null), slots: Array(s.pool).fill('free'), warns: {}, fatal: null, end: null, soil: '', order: -1 };
}

// 사건 하나를 상태에 반영한다. 행동(틱을 쓰는 사건)이면 true 를 돌려준다.
function apply(st, e) {
  const s = S(), at = (x, y) => +y * s.n + +x;
  switch (e[0]) {
    case 'M': st.tick = +e[1] + 1; st.x = +e[2]; st.y = +e[3]; return true;
    case 'P': st.tick = +e[1] + 1; st.tiles[at(e[2], e[3])] = { ripe: false, dead: false }; st.slots[+e[4]] = 'tile'; return true;
    case 'H': case 'X': {
      st.tick = +e[1] + 1; const k = at(e[2], e[3]);
      st.tiles[k] = null; st.slots[+e[4]] = 'hand';
      if (e[0] === 'X') st.waste++; else if (!s.ship) st.got++;
      if (k === st.order) st.order = -1;
      return true;
    }
    case 'N': st.tick = +e[1] + 1; return true;
    case 'E': st.tick = +e[1] + 1; st.warns[e[2]] = (st.warns[e[2]] || 0) + 1; if (WASTE_CODES.includes(e[2])) st.waste++; return true;
    case 'B': st.tick = +e[1] + 1; st.got = +e[2]; return true;
    case 'R': { const t = st.tiles[at(e[1], e[2])]; if (t) t.ripe = true; return false; }
    case 'D': { const t = st.tiles[at(e[1], e[2])]; if (t) t.dead = true; return false; }
    case 'F': st.tiles[at(e[1], e[2])] = { ripe: true, dead: false }; st.slots[+e[3]] = 'tile'; return false;
    case 'O': st.order = at(e[1], e[2]); return false;
    case 'S': st.soil = e[1] || ''; return false;
    case 'A': st.slots[+e[1]] = 'hand'; return false;
    case 'Z': st.slots[+e[1]] = 'free'; return false;
    case '!': st.fatal = e[2]; return true;
    case 'END': st.end = e; st.tick = +e[4]; return true;
  }
  return false;
}

function draw(st) {
  const s = S();
  document.getElementById('ggrid').innerHTML = st.tiles.map((t, k) => {
    const sand = st.soil[k] === 'D';
    const cls = [k === st.y * s.n + st.x && 'me', sand && 'sand', t && (t.dead ? 'dead' : 'soil'), k === st.order && 'ord'].filter(Boolean).join(' ');
    const em = t ? (t.dead ? '🥀' : t.ripe ? (sand ? '🎃' : '🥕') : '🌱') : '';
    return `<div class="gc ${cls}">${em ? `<span class="sp">${em}</span>` : ''}</div>`;
  }).join('');
  const used = st.slots.filter(x => x !== 'free').length;
  let h = `틱 <b>${st.tick}</b> / ${s.limit}<br>`;
  h += s.free ? `수확 <b>${st.got}</b><br>창고로 🥕 <b>${st.got * s.mult}</b>` : `${s.ship ? '출하' : '수확'} <b>${st.got}</b> / ${s.goal}<br>실수 <b>${st.waste}</b>`;
  if (s.heap) h += `<br>힙 <b>${used}</b> / ${s.pool}`;
  document.getElementById('gstat').innerHTML = h;
  const heap = document.getElementById('gheap');
  if (heap) heap.innerHTML = st.slots.map(x => x === 'tile' ? '<span class="hs tile">🌱</span>'
    : x === 'hand' ? (st.end ? '<span class="hs leak">🌿</span>' : '<span class="hs hand">🧺</span>') : '<span class="hs"></span>').join('');
}

function tabs() {
  const chip = (i, label) => `<button class="chip ${i === cur ? 'on' : ''}" data-i="${i}" ${open(i) ? '' : 'disabled'}>${open(i) ? '' : '🔒 '}${label}</button>`;
  document.getElementById('gtabs').innerHTML = STAGES.map((t, i) => chip(i, `${cleared(i) ? '✓ ' : ''}${i + 1}. ${t.title}`)).join('') + chip(FREE, '🌾 자유 농장');
  document.querySelectorAll('#gtabs .chip').forEach(b => b.onclick = () => { cur = +b.dataset.i; render(); });
}

function shop() {
  return `<div class="lbl">농장 키우기</div><div class="gshop">${UPS.map(u => {
    const l = lv(u.key), max = l >= u.costs.length;
    return `<div class="gup"><div>${u.icon} <b>${u.name}</b> <small class="soft">Lv ${l + 1}</small><br><span class="soft">${u.fmt(u.vals[l])}${max ? ' (최고)' : ` → ${u.fmt(u.vals[l + 1])}`}</span></div>
      ${max ? '' : `<button class="btn" data-up="${u.key}" ${bank() < u.costs[l] ? 'disabled' : ''}>🥕 ${u.costs[l]}</button>`}</div>`;
  }).join('')}</div>`;
}

function render() {
  token++;   // 재생 중이던 것을 멈춘다.
  const s = S();
  const speed = +(store.get('game:speed') ?? 1);
  const goal = s.free ? '' : `<p><b>목표</b> ${s.goal}개 ${s.ship ? '출하' : '수확'}하고 ${s.limit}틱 안에 farm() 끝내기. 실수 0${s.heap ? ', 누수 0' : ''}. <span class="soft">첫 클리어 보상 🥕 ${s.reward}${cleared(cur) ? ' (받음)' : ''}</span></p>`;
  const help = s.hints ? `<div class="row"><button class="btn" id="ghint">힌트 보기 (0/${s.hints.length})</button></div>
      <ol class="ghints" id="ghints"></ol>
      <details><summary>정답 보기</summary><pre>${esc(s.answer)}</pre><div class="row"><button class="btn" id="gans">이 코드를 코드 칸에 넣기</button></div></details>` : '';
  document.getElementById('view').innerHTML = `<div class="ghead"><h1>메모리 농장</h1><div class="gbank" id="gbank" title="창고의 당근"></div></div>
    <p class="soft">C++ 코드로 드론을 움직여 밭을 가꿉니다. 단계를 처음 깨면 당근을 받고, 3단계를 깨면 열리는 자유 농장에서 당근을 모아 농장을 키울 수 있습니다. 내 코드는 <code>void farm()</code> 안에 씁니다.</p>
    <div class="gtabs" id="gtabs"></div>
    <section class="prob"><div class="pb">
      <div class="lbl">${s.free ? '자유 농장 · 자동화' : `${cur + 1}단계 · ${s.learn}`}</div>
      <p>${s.text}</p>
      ${goal}
      ${s.free ? shop() : ''}
      <details><summary>쓸 수 있는 함수</summary><pre>${esc(s.api)}</pre></details>
      ${help}
      <div class="gfield"><div class="gboard"><div class="ggrid" id="ggrid" style="grid-template-columns:repeat(${s.n},1fr);--n:${s.n}"></div></div><div class="gstat" id="gstat"></div></div>
      ${s.heap ? `<div class="lbl">힙 (Crop 자리 ${s.pool}칸)</div><div class="gheap" id="gheap"></div><small class="soft">🌱 밭에 심음 · 🧺 꺼냈지만 아직 해제 안 함 · 🌿 끝까지 해제 안 함(누수)</small>` : ''}
      <div class="lbl">코드</div>
      <textarea class="code" id="gcode" spellcheck="false" autocapitalize="off" autocorrect="off" autocomplete="off">${esc(store.get(`game:code:${cur}`) ?? s.starter)}</textarea>
      <div class="row">
        <button class="btn main" id="grun">실행 (Ctrl+Enter)</button>
        <button class="btn" id="greset">처음 코드로</button>
        <select id="gspeed" aria-label="재생 속도">${SPEEDS.map((x, i) => `<option value="${i}" ${i === speed ? 'selected' : ''}>${x[0]}</option>`).join('')}</select>
      </div>
      <div class="res" id="gres"></div>
    </div></section>`;
  bankUI();
  tabs();
  draw(fresh());
  const ta = document.getElementById('gcode');
  ta.addEventListener('input', () => store.set(`game:code:${cur}`, ta.value));
  ta.addEventListener('keydown', e => {
    if (e.key === 'Tab') { e.preventDefault(); ta.setRangeText('    ', ta.selectionStart, ta.selectionEnd, 'end'); }
    if (e.key === 'Enter' && e.ctrlKey) run();
  });
  document.getElementById('grun').onclick = run;
  document.getElementById('greset').onclick = () => { ta.value = s.starter; store.set(`game:code:${cur}`, s.starter); };
  document.getElementById('gspeed').onchange = e => store.set('game:speed', e.target.value);
  document.querySelectorAll('[data-up]').forEach(b => b.onclick = () => {
    const u = UPS.find(x => x.key === b.dataset.up), l = lv(u.key);
    if (l >= u.costs.length || bank() < u.costs[l]) return;
    addBank(-u.costs[l]);
    store.set(`game:up:${u.key}`, String(l + 1));
    render();
  });
  if (!s.hints) return;
  let shown = 0;
  document.getElementById('ghint').onclick = e => {
    if (shown >= s.hints.length) return;
    document.getElementById('ghints').insertAdjacentHTML('beforeend', `<li>${s.hints[shown++]}</li>`);
    e.target.textContent = `힌트 보기 (${shown}/${s.hints.length})`;
    e.target.disabled = shown >= s.hints.length;
  };
  document.getElementById('gans').onclick = () => { ta.value = s.answer; store.set(`game:code:${cur}`, s.answer); ta.scrollIntoView({ block: 'center' }); };
}

const fixLines = (log, off) => log.replace(/(?:test\.cc|main\.cpp):(\d+)(?::\d+)?/g,
  (m, n) => +n > off ? `내 코드 ${n - off}번 줄` : `농장 헤더 ${n}번 줄`);

async function run() {
  const my = ++token, res = document.getElementById('gres'), btn = document.getElementById('grun');
  const s = S(), code = normalizeCode(document.getElementById('gcode').value);
  const broke = s.rule && s.rule(code);
  if (broke) { res.innerHTML = `<div class="head fail">규칙 위반</div><p>${esc(broke)}</p>`; return; }
  const { text, offset } = source(s, code);
  btn.disabled = true;
  res.innerHTML = '<span class="soft">컴파일하고 실행하는 중... (처음에는 컴파일러를 받느라 오래 걸릴 수 있습니다)</span>';
  let r;
  try {
    r = await api('/api/runcode', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: text }) });
  } catch (e) { r = { error: '서버에 연결하지 못했습니다. ' + e }; }
  if (my !== token) return;
  btn.disabled = false;
  if (r.error) { res.innerHTML = `<span class="fail">${esc(String(r.error))}</span>`; return; }
  if (r.stage === 'compile') {
    const log = fixLines(r.log, offset);
    const first = log.split('\n').find(l => /error/.test(l)) || log.split('\n')[0] || '';
    res.innerHTML = `<div class="head fail">컴파일 실패</div><pre>${esc(first)}</pre><details><summary>전체 메시지 보기</summary><pre>${esc(log)}</pre></details>`;
    return;
  }
  if (r.stage === 'timeout') { res.innerHTML = '<div class="head fail">시간 초과</div><p>프로그램이 너무 오래 돕니다. 무한 루프인지 확인하세요.</p>'; return; }

  const x = r.results[0], { events, out } = parse(x.stdout);
  res.innerHTML = '<span class="soft">재생 중...</span>';
  const st = fresh(), [, per, ms] = SPEEDS[+document.getElementById('gspeed').value];
  let k = 0;
  for (const e of events) {
    if (my !== token) return;
    if (apply(st, e) && per && ++k % per === 0) { draw(st); await sleep(ms); }
    if (st.end) break;
  }
  draw(st);

  const v = verdict(s, st.end);
  let h = `<div class="head ${v.ok ? 'pass' : 'fail'}">${s.free ? (v.ok ? '수확 끝!' : '실패') : v.ok ? '클리어!' : '실패'}</div><p>${esc(v.msg)}</p>`;
  if (st.fatal) h += `<div class="hint"><b>크래시</b> ${esc(MSG[st.fatal] || st.fatal)}</div>`;
  const warns = Object.entries(st.warns);
  if (warns.length) h += `<details><summary>경고 ${warns.reduce((a, [, c]) => a + c, 0)}개</summary><ul>${warns.map(([c, n]) => `<li>${esc(MSG[c] || c)} (${n}번)</li>`).join('')}</ul></details>`;
  if (!st.end && (x.exit || x.err)) h += `<pre>${esc(`종료 코드 ${x.exit}\n${x.err || ''}`)}</pre>`;
  if (out.length) h += `<details ${v.ok ? '' : 'open'}><summary>내 코드의 출력</summary><pre>${esc(out.join('\n'))}</pre></details>`;
  if (v.ok && s.free) {
    const gain = +st.end[1] * s.mult;
    if (gain) { addBank(gain); bankUI(true); }
  } else if (v.ok) {
    if (!cleared(cur)) { addBank(s.reward); bankUI(true); h += `<p>첫 클리어 보상으로 당근 ${s.reward}개를 받았습니다.</p>`; }
    store.set(`game:clear:${cur}`, '1');
    tabs();
    if (cur + 1 < STAGES.length) h += `<div class="row"><button class="btn main" id="gnext">다음 단계로</button></div>`;
    else h += '<p>모든 단계를 깼습니다. 자유 농장에서 농장을 끝까지 키워 보세요.</p>';
    if (cur === 2) h += '<p>자유 농장이 열렸습니다. 위의 🌾 자유 농장 탭에서 당근을 모아 농장을 키울 수 있습니다.</p>';
  }
  res.innerHTML = h;
  const next = document.getElementById('gnext');
  if (next) next.onclick = () => { cur++; render(); window.scrollTo(0, 0); };
}

window.showGame = function () {
  style();
  if (cur === null) { cur = STAGES.findIndex((_, i) => !cleared(i)); if (cur < 0) cur = FREE; }
  render();
  window.scrollTo(0, 0);
};
})();
