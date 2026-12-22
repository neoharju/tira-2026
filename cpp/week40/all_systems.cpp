// The list of the systems in this build. CMake defines W40_STORE and the others
// for each system of the folder `systems`.
#include "system.hpp"

namespace w40 {

void add_links(std::vector<System>&);
void add_store(std::vector<System>&);
void add_search(std::vector<System>&);
void add_routes(std::vector<System>&);
void add_sales(std::vector<System>&);

std::vector<System> all_systems() {
    std::vector<System> systems;
#ifdef W40_STORE
    add_store(systems);
#endif
#ifdef W40_SEARCH
    add_search(systems);
#endif
#ifdef W40_ROUTES
    add_routes(systems);
#endif
#ifdef W40_SALES
    add_sales(systems);
#endif
    add_links(systems);
    return systems;
}

}  // namespace w40
