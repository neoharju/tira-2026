// Week 37: CMake puts this file before the first line of task5_double.cpp. This
// file is given (you do not need to change it).
//
// The standard library can read a number too. In task 5 you write this function,
// so the compiler refuses the names below in that file. The headers that use them
// come first, because `poison` works only from its own line on.
#pragma once
#include <algorithm>
#include <charconv>
#include <chrono>
#include <cmath>
#include <complex>
#include <cstdio>
#include <cstdlib>
#include <filesystem>
#include <format>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <iterator>
#include <locale>
#include <print>
#include <random>
#include <regex>
#include <sstream>
#include <stdexcept>
#include <string>
#include <string_view>

#pragma GCC poison from_chars strtod strtof strtold strtof32x strtof64 strtod_l stod stof stold atof
#pragma GCC poison scanf sscanf fscanf vsscanf istringstream stringstream istream_iterator num_get
