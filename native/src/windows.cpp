// Two small things the runtime expects on Windows
#ifdef _WIN32
#include <cstdint>
#include <windows.h>
#undef MemoryFence
namespace llvh { namespace sys {
void MemoryFence() { MemoryBarrier(); }
typedef uint32_t cas_flag;
cas_flag CompareAndSwap(volatile cas_flag *p, cas_flag to, cas_flag was) { return (cas_flag)InterlockedCompareExchange((volatile LONG *)p, (LONG)to, (LONG)was); }
} }
#endif
