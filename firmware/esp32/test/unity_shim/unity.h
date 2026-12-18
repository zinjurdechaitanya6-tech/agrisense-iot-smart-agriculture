#pragma once

#include <cmath>
#include <cstdio>
#include <cstring>

namespace unity_shim {
inline int g_testsRun = 0;
inline int g_testsFailed = 0;
inline bool g_currentFailed = false;
}  // namespace unity_shim

#define UNITY_BEGIN() (unity_shim::g_testsRun = 0, unity_shim::g_testsFailed = 0)
#define UNITY_END()                                                                      \
  (std::printf("\n-----------------------\n%d Tests %d Failures 0 Ignored\n",           \
               unity_shim::g_testsRun, unity_shim::g_testsFailed),                       \
   unity_shim::g_testsFailed)

#define RUN_TEST(fn)                                                                     \
  do {                                                                                   \
    unity_shim::g_testsRun++;                                                            \
    unity_shim::g_currentFailed = false;                                                 \
    fn();                                                                                \
    if (unity_shim::g_currentFailed) {                                                   \
      unity_shim::g_testsFailed++;                                                       \
      std::printf("FAIL: %s\n", #fn);                                                    \
    } else {                                                                             \
      std::printf("PASS: %s\n", #fn);                                                    \
    }                                                                                    \
  } while (0)

#define TEST_ASSERT_TRUE(cond)                                                           \
  do {                                                                                   \
    if (!(cond)) {                                                                       \
      std::printf("  Assertion failed (%s:%d): %s\n", __FILE__, __LINE__, #cond);        \
      unity_shim::g_currentFailed = true;                                                \
      return;                                                                            \
    }                                                                                    \
  } while (0)

#define TEST_ASSERT_FALSE(cond) TEST_ASSERT_TRUE(!(cond))
#define TEST_ASSERT_EQUAL_INT(exp, act) TEST_ASSERT_TRUE((exp) == (act))
#define TEST_ASSERT_EQUAL_STRING(exp, act) TEST_ASSERT_TRUE(std::strcmp((exp), (act)) == 0)
#define TEST_ASSERT_FLOAT_WITHIN(delta, exp, act) \
  TEST_ASSERT_TRUE(std::fabs((exp) - (act)) <= (delta))
